/**
 * Billing engine: what a seller owes Karobar for one month (Pakistan time).
 *
 * Rules (integer rupees):
 *  - Commission: plan % (the plan in force when the order was delivered) of each order delivered
 *    in the month that is still `delivered` (cancelled / returned orders don't count), on
 *    `total − amountRefunded`. The month's first `freeOrdersPerMonth` delivered orders (by delivery
 *    time; free-orders count from the plan in force at month end) carry no commission. Rounded once
 *    per commission rate.
 *  - Monthly fee: from the plan in force at month end. Pro-rated by days only in the seller's first
 *    month (their first plan started during the month).
 *  - AI fee: per order the AI agent booked (createdBy agent) in the month that isn't cancelled,
 *    at the fee of the plan in force when it was booked.
 *  - Shipping margin: the markup on parcels booked in the month (booking not cancelled). It's already
 *    inside the parcel price the seller paid, so it is revenue but never an invoice line.
 *  - Manual charges: every pending charge not yet on an invoice that was due (or, without a due
 *    date, created) before the month ended.
 *  - A seller without a plan is on the Free plan; a plan past its `validUntil` no longer applies.
 */
import { Types } from "mongoose";

import { connectDB } from "@/lib/db";
import Charge, { type ICharge } from "@/models/Charge";
import type { IInvoiceLine, IInvoiceUsage } from "@/models/Invoice";
import Order from "@/models/Order";
import PricingPlan, { type IPlanTerms } from "@/models/PricingPlan";
import Shipment from "@/models/Shipment";
import User from "@/models/User";

import { pctOf } from "./estimate";
import { periodFromKey, periodLabel, type BillingPeriod } from "./period";
import { planAt, termsOf, type PlanVersion } from "./plans";

const DAY = 86_400_000;

export interface DeliveredOrderRow {
  sellerId: Types.ObjectId;
  orderNumber?: string;
  total: number;
  amountRefunded?: number;
  deliveredAt: Date;
}
export interface AiOrderRow {
  sellerId: Types.ObjectId;
  createdAt: Date;
}
export interface ShipmentRow {
  sellerId: Types.ObjectId;
  margin: number;
  bookedAt: Date;
}
export type ChargeRow = Pick<ICharge, "_id" | "sellerId" | "amount" | "description" | "dueDate" | "createdAt" | "frequency" | "periodKey">;

export interface SellerMonthData {
  plans: PlanVersion[];
  delivered: DeliveredOrderRow[];
  ai: AiOrderRow[];
  shipments: ShipmentRow[];
  charges: ChargeRow[];
}

export interface Bill {
  periodKey: string;
  lines: IInvoiceLine[];
  total: number;
  usage: IInvoiceUsage;
  /** Revenue by stream (incl. the hidden shipping margin). */
  revenue: { commission: number; monthlyFee: number; aiFee: number; shippingMargin: number; charges: number; total: number };
  /** Plan in force at month end (null = Free / no plan). */
  planSnapshot: IPlanTerms;
}

const rs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-US")}`;

/** Pure: applies the rules above to one seller's month of data. */
export function calculateBill(period: BillingPeriod, data: SellerMonthData): Bill {
  const lastMoment = new Date(period.end.getTime() - 1);
  const endPlan = planAt(data.plans, lastMoment);
  const endTerms = termsOf(endPlan);
  const lines: IInvoiceLine[] = [];
  const label = periodLabel(period.key);

  // Monthly fee (pro-rated in the first month).
  let monthlyFee = 0;
  if (endTerms.planType === "custom" && endTerms.monthlyFee > 0) {
    const firstStart = data.plans.filter((p) => !p.cancelledAt).reduce<Date | null>((min, p) => (!min || p.validFrom < min ? p.validFrom : min), null);
    const daysInMonth = Math.round((period.end.getTime() - period.start.getTime()) / DAY);
    if (firstStart && firstStart > period.start) {
      const days = Math.max(1, Math.ceil((period.end.getTime() - firstStart.getTime()) / DAY));
      monthlyFee = Math.round((endTerms.monthlyFee * days) / daysInMonth);
      lines.push({ type: "monthly_fee", description: `Monthly fee — ${label} (${days} of ${daysInMonth} days)`, quantity: 1, unitAmount: monthlyFee, amount: monthlyFee, chargeId: null });
    } else {
      monthlyFee = endTerms.monthlyFee;
      lines.push({ type: "monthly_fee", description: `Monthly fee — ${label}`, quantity: 1, unitAmount: monthlyFee, amount: monthlyFee, chargeId: null });
    }
  }

  // Commission on delivered orders after the free ones.
  const delivered = [...data.delivered].sort((a, b) => a.deliveredAt.getTime() - b.deliveredAt.getTime());
  const freeCount = Math.min(delivered.length, endTerms.freeOrdersPerMonth);
  const byRate = new Map<number, { base: number; orders: number }>();
  let deliveredValue = 0;
  let commissionBase = 0;
  delivered.forEach((o, i) => {
    const value = Math.max(0, (o.total ?? 0) - (o.amountRefunded ?? 0));
    deliveredValue += value;
    if (i < freeCount) return;
    const pct = termsOf(planAt(data.plans, o.deliveredAt)).commissionPercent;
    if (pct <= 0) return;
    const g = byRate.get(pct) ?? { base: 0, orders: 0 };
    g.base += value;
    g.orders += 1;
    byRate.set(pct, g);
    commissionBase += value;
  });
  let commission = 0;
  for (const [pct, g] of [...byRate.entries()].sort((a, b) => a[0] - b[0])) {
    const amount = pctOf(g.base, pct);
    if (amount <= 0) continue;
    commission += amount;
    const free = freeCount > 0 && byRate.size === 1 ? ` after the first ${freeCount} free` : "";
    lines.push({
      type: "commission",
      description: `Commission ${pct}% on ${rs(g.base)} delivered sales (${g.orders} ${g.orders === 1 ? "order" : "orders"}${free})`,
      quantity: 1,
      unitAmount: amount,
      amount,
      chargeId: null,
    });
  }

  // AI fee per AI-booked order.
  const aiByFee = new Map<number, number>();
  for (const o of data.ai) {
    const fee = termsOf(planAt(data.plans, o.createdAt)).aiFeePerOrder;
    if (fee > 0) aiByFee.set(fee, (aiByFee.get(fee) ?? 0) + 1);
  }
  let aiFee = 0;
  for (const [fee, count] of [...aiByFee.entries()].sort((a, b) => a[0] - b[0])) {
    aiFee += fee * count;
    lines.push({ type: "ai_fee", description: `AI agent orders (${count} × ${rs(fee)})`, quantity: count, unitAmount: fee, amount: fee * count, chargeId: null });
  }

  // Manual charges.
  let charges = 0;
  const due = [...data.charges].sort((a, b) => (a.dueDate ?? a.createdAt).getTime() - (b.dueDate ?? b.createdAt).getTime());
  for (const c of due) {
    charges += c.amount;
    const description = c.frequency === "monthly" && c.periodKey ? `${c.description} (${periodLabel(c.periodKey, true)})` : c.description;
    lines.push({ type: "charge", description, quantity: 1, unitAmount: c.amount, amount: c.amount, chargeId: c._id });
  }

  const shippingMargin = data.shipments.reduce((sum, s) => sum + Math.max(0, s.margin), 0);
  const total = lines.reduce((sum, l) => sum + l.amount, 0);
  return {
    periodKey: period.key,
    lines,
    total,
    usage: {
      deliveredOrders: delivered.length,
      deliveredValue,
      freeOrders: freeCount,
      commissionBase,
      aiOrders: data.ai.length,
      shipments: data.shipments.length,
      shippingMargin,
    },
    revenue: { commission, monthlyFee, aiFee, shippingMargin, charges, total: total + shippingMargin },
    planSnapshot: endTerms,
  };
}

// ---------------------------------------------------------------------------
// Loading a month of data
// ---------------------------------------------------------------------------

function emptyData(): SellerMonthData {
  return { plans: [], delivered: [], ai: [], shipments: [], charges: [] };
}

/**
 * Loads one month of billing data for the given sellers (or every seller with activity / a plan).
 * `includeCharges: false` skips manual charges (finance uses dated charges instead).
 */
export async function loadMonthData(
  periodKey: string,
  options: { sellerIds?: Types.ObjectId[]; includeCharges?: boolean } = {}
): Promise<Map<string, SellerMonthData>> {
  await connectDB();
  const period = periodFromKey(periodKey);
  const range = { $gte: period.start, $lt: period.end };
  const sellerFilter = options.sellerIds ? { sellerId: { $in: options.sellerIds } } : {};

  const [delivered, ai, shipments, plans, charges] = await Promise.all([
    Order.find({ ...sellerFilter, status: "delivered", deliveredAt: range }, { sellerId: 1, orderNumber: 1, total: 1, amountRefunded: 1, deliveredAt: 1 }).lean<DeliveredOrderRow[]>(),
    Order.find({ ...sellerFilter, "createdBy.type": "agent", status: { $ne: "cancelled" }, createdAt: range }, { sellerId: 1, createdAt: 1 }).lean<AiOrderRow[]>(),
    Shipment.find(
      { ...sellerFilter, mode: { $ne: "self" }, cancelledAt: null, $or: [{ bookedAt: range }, { bookedAt: null, createdAt: range }] },
      { sellerId: 1, bookedAt: 1, createdAt: 1, "fees.markup": 1 }
    ).lean<{ sellerId: Types.ObjectId; bookedAt?: Date | null; createdAt: Date; fees?: { markup?: number } }[]>(),
    PricingPlan.find({ ...sellerFilter, validFrom: { $lt: period.end } }).lean<PlanVersion[]>(),
    options.includeCharges === false
      ? Promise.resolve([] as ChargeRow[])
      : Charge.find(
          { ...sellerFilter, status: "pending", invoiceId: null, $or: [{ dueDate: { $lt: period.end } }, { dueDate: null, createdAt: { $lt: period.end } }] },
          { sellerId: 1, amount: 1, description: 1, dueDate: 1, createdAt: 1, frequency: 1, periodKey: 1 }
        ).lean<ChargeRow[]>(),
  ]);

  const map = new Map<string, SellerMonthData>();
  const get = (id: Types.ObjectId) => {
    const key = id.toString();
    let d = map.get(key);
    if (!d) map.set(key, (d = emptyData()));
    return d;
  };
  for (const p of plans) get(p.sellerId).plans.push(p);
  for (const o of delivered) get(o.sellerId).delivered.push(o);
  for (const o of ai) get(o.sellerId).ai.push(o);
  for (const s of shipments) get(s.sellerId).shipments.push({ sellerId: s.sellerId, margin: s.fees?.markup ?? 0, bookedAt: s.bookedAt ?? s.createdAt });
  for (const c of charges) get(c.sellerId).charges.push(c);

  // Admin accounts are never billed.
  if (map.size) {
    const admins = await User.find({ _id: { $in: [...map.keys()].map((k) => new Types.ObjectId(k)) }, role: "admin" }, { _id: 1 }).lean();
    for (const a of admins) map.delete(a._id.toString());
  }
  return map;
}

/** One seller's bill for a month (what an invoice would contain right now). */
export async function computeSellerBill(sellerId: Types.ObjectId, periodKey: string): Promise<Bill> {
  const data = await loadMonthData(periodKey, { sellerIds: [sellerId] });
  return calculateBill(periodFromKey(periodKey), data.get(sellerId.toString()) ?? emptyData());
}

/** Every seller's bill for a month, keyed by seller id. */
export async function computeAllBills(periodKey: string, options: { includeCharges?: boolean; sellerIds?: Types.ObjectId[] } = {}): Promise<Map<string, Bill>> {
  const period = periodFromKey(periodKey);
  const data = await loadMonthData(periodKey, options);
  const out = new Map<string, Bill>();
  for (const [id, d] of data) out.set(id, calculateBill(period, d));
  return out;
}
