/**
 * Platform finance: revenue per seller and stream (accrued by the billing engine), what was
 * billed and collected, outstanding and overdue amounts, a trend over months, and CSV.
 */
import { Types } from "mongoose";

import { connectDB } from "@/lib/db";
import Charge from "@/models/Charge";
import Invoice, { type IInvoice } from "@/models/Invoice";
import PricingPlan from "@/models/PricingPlan";
import User from "@/models/User";

import { computeAllBills } from "./engine";
import { invoiceBalance, OPEN_INVOICE_STATUSES } from "./invoices";
import { periodFromKey, periodLabel, recentPeriodKeys } from "./period";

export interface StreamTotals {
  commission: number;
  monthlyFee: number;
  aiFee: number;
  shippingMargin: number;
  charges: number;
  total: number;
}

const zero = (): StreamTotals => ({ commission: 0, monthlyFee: 0, aiFee: 0, shippingMargin: 0, charges: 0, total: 0 });

function add(into: StreamTotals, s: Partial<StreamTotals>) {
  into.commission += s.commission ?? 0;
  into.monthlyFee += s.monthlyFee ?? 0;
  into.aiFee += s.aiFee ?? 0;
  into.shippingMargin += s.shippingMargin ?? 0;
  into.charges += s.charges ?? 0;
  into.total = into.commission + into.monthlyFee + into.aiFee + into.shippingMargin + into.charges;
}

/** Revenue by stream for a month, per seller (manual charges dated in the month: due date, else created). */
export async function monthRevenue(periodKey: string): Promise<{ bySeller: Map<string, StreamTotals>; totals: StreamTotals }> {
  await connectDB();
  const period = periodFromKey(periodKey);
  const range = { $gte: period.start, $lt: period.end };
  const [bills, charges] = await Promise.all([
    computeAllBills(periodKey, { includeCharges: false }),
    Charge.find({ status: { $in: ["pending", "paid"] }, $or: [{ dueDate: range }, { dueDate: null, createdAt: range }] }, { sellerId: 1, amount: 1 }).lean(),
  ]);
  const bySeller = new Map<string, StreamTotals>();
  const totals = zero();
  const row = (id: string) => {
    let r = bySeller.get(id);
    if (!r) bySeller.set(id, (r = zero()));
    return r;
  };
  for (const [id, bill] of bills) {
    const { commission, monthlyFee, aiFee, shippingMargin } = bill.revenue;
    if (commission + monthlyFee + aiFee + shippingMargin === 0) continue;
    add(row(id), { commission, monthlyFee, aiFee, shippingMargin });
  }
  for (const c of charges) add(row(c.sellerId.toString()), { charges: c.amount });
  for (const r of bySeller.values()) add(totals, r);
  return { bySeller, totals };
}

/** Money received in a month: invoice payments + charges paid directly. */
export async function monthCollected(periodKey: string): Promise<{ bySeller: Map<string, number>; total: number }> {
  await connectDB();
  const period = periodFromKey(periodKey);
  const range = { $gte: period.start, $lt: period.end };
  const [invoices, charges] = await Promise.all([
    Invoice.find({ "payments.at": range }, { sellerId: 1, payments: 1 }).lean<Pick<IInvoice, "sellerId" | "payments">[]>(),
    Charge.find({ status: "paid", invoiceId: null, paidAt: range }, { sellerId: 1, amount: 1 }).lean(),
  ]);
  const bySeller = new Map<string, number>();
  const bump = (id: string, n: number) => bySeller.set(id, (bySeller.get(id) ?? 0) + n);
  for (const inv of invoices) for (const p of inv.payments) if (p.at >= period.start && p.at < period.end) bump(inv.sellerId.toString(), p.amount);
  for (const c of charges) bump(c.sellerId.toString(), c.amount);
  return { bySeller, total: [...bySeller.values()].reduce((a, b) => a + b, 0) };
}

/** What sellers owe right now: open invoice balances + pending charges not yet invoiced. */
export async function outstandingBySeller(now = new Date()): Promise<Map<string, { outstanding: number; overdue: number; overdueInvoices: number }>> {
  await connectDB();
  const [invoices, charges] = await Promise.all([
    Invoice.find({ status: { $in: OPEN_INVOICE_STATUSES } }, { sellerId: 1, status: 1, total: 1, amountPaid: 1, dueAt: 1 }).lean<Pick<IInvoice, "sellerId" | "status" | "total" | "amountPaid" | "dueAt">[]>(),
    Charge.find({ status: "pending", invoiceId: null }, { sellerId: 1, amount: 1, dueDate: 1 }).lean(),
  ]);
  const map = new Map<string, { outstanding: number; overdue: number; overdueInvoices: number }>();
  const get = (id: string) => {
    let r = map.get(id);
    if (!r) map.set(id, (r = { outstanding: 0, overdue: 0, overdueInvoices: 0 }));
    return r;
  };
  for (const inv of invoices) {
    const r = get(inv.sellerId.toString());
    const bal = invoiceBalance(inv);
    r.outstanding += bal;
    if (inv.status === "overdue" || (inv.dueAt && inv.dueAt < now)) {
      r.overdue += bal;
      r.overdueInvoices += 1;
    }
  }
  for (const c of charges) {
    const r = get(c.sellerId.toString());
    r.outstanding += c.amount;
    if (c.dueDate && c.dueDate < now) r.overdue += c.amount;
  }
  return map;
}

export interface FinanceRow extends StreamTotals {
  sellerId: string;
  businessName: string;
  fullName: string;
  planType: "free" | "custom";
  billed: number;
  invoiceNumber: string | null;
  invoiceStatus: string | null;
  collected: number;
  outstanding: number;
  overdue: number;
}

export async function getFinance(periodKey: string, now = new Date()) {
  await connectDB();
  const [revenue, collected, outstanding, invoices] = await Promise.all([
    monthRevenue(periodKey),
    monthCollected(periodKey),
    outstandingBySeller(now),
    Invoice.find({ periodKey, status: { $ne: "void" } }, { sellerId: 1, total: 1, invoiceNumber: 1, status: 1 }).lean(),
  ]);
  const invBySeller = new Map(invoices.map((i) => [i.sellerId.toString(), i]));
  const ids = new Set<string>([...revenue.bySeller.keys(), ...collected.bySeller.keys(), ...invBySeller.keys(), ...outstanding.keys()]);
  const oids = [...ids].map((id) => new Types.ObjectId(id));
  const [sellers, plans] = await Promise.all([
    User.find({ _id: { $in: oids }, role: "seller" }, { businessName: 1, fullName: 1 }).lean(),
    PricingPlan.find({ sellerId: { $in: oids }, isActive: true }, { sellerId: 1, planType: 1 }).lean(),
  ]);
  const planBySeller = new Map(plans.map((p) => [p.sellerId.toString(), p.planType]));
  const rows: FinanceRow[] = sellers.map((s) => {
    const id = s._id.toString();
    const r = revenue.bySeller.get(id) ?? zero();
    const inv = invBySeller.get(id);
    const o = outstanding.get(id);
    return {
      sellerId: id,
      businessName: s.businessName || s.fullName,
      fullName: s.fullName,
      planType: planBySeller.get(id) === "custom" ? "custom" : "free",
      ...r,
      billed: inv?.total ?? 0,
      invoiceNumber: inv?.invoiceNumber ?? null,
      invoiceStatus: inv?.status ?? null,
      collected: collected.bySeller.get(id) ?? 0,
      outstanding: o?.outstanding ?? 0,
      overdue: o?.overdue ?? 0,
    };
  });
  rows.sort((a, b) => b.total - a.total || b.outstanding - a.outstanding || a.businessName.localeCompare(b.businessName));
  const outstandingTotal = [...outstanding.values()].reduce((a, b) => a + b.outstanding, 0);
  const overdueTotal = [...outstanding.values()].reduce((a, b) => a + b.overdue, 0);
  return {
    periodKey,
    periodLabel: periodLabel(periodKey),
    totals: { ...revenue.totals, billed: invoices.reduce((a, i) => a + i.total, 0), collected: collected.total, outstanding: outstandingTotal, overdue: overdueTotal },
    rows,
  };
}

/** Revenue by stream and collected, for the last `months` months ending with `periodKey`. */
export async function getFinanceTrend(periodKey: string, months = 6) {
  const keys = recentPeriodKeys(periodKey, months);
  const out = [];
  for (const key of keys) {
    const [rev, col] = await Promise.all([monthRevenue(key), monthCollected(key)]);
    out.push({ periodKey: key, label: periodLabel(key, true), ...rev.totals, collected: col.total });
  }
  return out;
}

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function financeCsv(periodKey: string): Promise<string> {
  const { rows, totals } = await getFinance(periodKey);
  const header = ["Business", "Owner", "Plan", "Commission", "Monthly fee", "AI fees", "Shipping margin", "Manual charges", "Revenue", "Invoice", "Invoice status", "Billed", "Collected", "Outstanding", "Overdue"];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [r.businessName, r.fullName, r.planType, r.commission, r.monthlyFee, r.aiFee, r.shippingMargin, r.charges, r.total, r.invoiceNumber ?? "", r.invoiceStatus ?? "", r.billed, r.collected, r.outstanding, r.overdue]
        .map(csvCell)
        .join(",")
    );
  }
  lines.push(["Total", "", "", totals.commission, totals.monthlyFee, totals.aiFee, totals.shippingMargin, totals.charges, totals.total, "", "", totals.billed, totals.collected, totals.outstanding, totals.overdue].map(csvCell).join(","));
  return lines.join("\n") + "\n";
}
