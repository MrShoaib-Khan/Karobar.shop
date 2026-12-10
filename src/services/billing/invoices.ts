/**
 * Platform invoices to sellers: issue (from the engine), record payments, void, overdue.
 * Numbers are global per calendar year of issue: INV-2026-0001, INV-2026-0002…
 */
import mongoose, { Types, type ClientSession } from "mongoose";

import { HttpError, badRequest, conflict, notFound } from "@/lib/api/errors";
import { connectDB } from "@/lib/db";
import Charge from "@/models/Charge";
import { nextSequence } from "@/models/Counter";
import Invoice, { type IInvoice } from "@/models/Invoice";
import LedgerEntry from "@/models/LedgerEntry";
import User from "@/models/User";
import { notify } from "@/services/notifications";
import { formatDate, formatRs } from "@/services/orders/format";

import { computeAllBills, computeSellerBill, type Bill } from "./engine";
import type { BillingPaymentMethod } from "./labels";
import { invoiceDueDays } from "./payment-info";
import { periodFromKey, periodKeyOf, periodLabel } from "./period";

const DAY = 86_400_000;
export const OPEN_INVOICE_STATUSES = ["issued", "partially_paid", "overdue"] as const;

export function formatInvoiceNumber(year: number, seq: number): string {
  return `INV-${year}-${String(seq).padStart(4, "0")}`;
}

export async function nextInvoiceNumber(at: Date, session?: ClientSession): Promise<string> {
  const year = Number(periodKeyOf(at).slice(0, 4));
  return formatInvoiceNumber(year, await nextSequence(null, `invoice-${year}`, { session }));
}

async function withTxn<T>(fn: (s: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let out: T | undefined;
    await session.withTransaction(async () => {
      out = await fn(session);
    });
    return out as T;
  } finally {
    await session.endSession();
  }
}

function assertBillable(periodKey: string, now: Date) {
  if (periodFromKey(periodKey).end > now) throw badRequest(`${periodLabel(periodKey)} isn't over yet. Invoices are issued after the month ends.`, undefined, "PERIOD_OPEN");
}

/**
 * Issues one seller's invoice for a finished month. Throws 409 when a (non-void) invoice exists and
 * 400 when there is nothing to bill. Manual charges on it are linked (invoiceId).
 */
export async function issueInvoice(
  sellerId: Types.ObjectId,
  periodKey: string,
  options: { adminId?: Types.ObjectId | null; now?: Date; bill?: Bill } = {}
): Promise<IInvoice> {
  await connectDB();
  const now = options.now ?? new Date();
  assertBillable(periodKey, now);
  const seller = await User.findOne({ _id: sellerId, role: "seller" }).select("_id").lean();
  if (!seller) throw notFound("Seller not found");
  const existing = await Invoice.findOne({ sellerId, periodKey, status: { $ne: "void" } }).select("invoiceNumber").lean();
  if (existing) throw conflict(`${periodLabel(periodKey)} is already billed (${existing.invoiceNumber}).`, "ALREADY_INVOICED");

  const bill = options.bill ?? (await computeSellerBill(sellerId, periodKey));
  if (bill.total <= 0) throw badRequest(`Nothing to bill for ${periodLabel(periodKey)}.`, undefined, "NOTHING_TO_BILL");
  const period = periodFromKey(periodKey);

  const invoice = await withTxn(async (session) => {
    const invoiceNumber = await nextInvoiceNumber(now, session);
    const [invoice] = await Invoice.create(
      [
        {
          sellerId,
          invoiceNumber,
          periodKey,
          periodStart: period.start,
          periodEnd: new Date(period.end.getTime() - 1),
          lines: bill.lines,
          subtotal: bill.total,
          total: bill.total,
          amountPaid: 0,
          status: "issued",
          issuedAt: now,
          dueAt: new Date(now.getTime() + invoiceDueDays() * DAY),
          planSnapshot: bill.planSnapshot,
          usage: bill.usage,
          createdBy: options.adminId ?? null,
        },
      ],
      { session }
    );
    const chargeIds = bill.lines.filter((l) => l.chargeId).map((l) => l.chargeId!);
    if (chargeIds.length) {
      const res = await Charge.updateMany({ _id: { $in: chargeIds }, status: "pending", invoiceId: null }, { $set: { invoiceId: invoice._id } }, { session });
      if (res.modifiedCount !== chargeIds.length) throw conflict("A charge changed while billing. Please try again.", "CHARGES_CHANGED");
    }
    return invoice.toObject() as IInvoice;
  });
  await tellSeller(invoice, "issued");
  return invoice;
}

/** Bell (+ email if the seller wants billing emails): a new invoice, or one that is now overdue. Best effort. */
async function tellSeller(invoice: Pick<IInvoice, "_id" | "sellerId" | "invoiceNumber" | "periodKey" | "total" | "amountPaid" | "dueAt">, kind: "issued" | "overdue") {
  const due = Math.max(0, invoice.total - (invoice.amountPaid ?? 0));
  try {
    await notify(invoice.sellerId, {
      type: "invoice",
      title: kind === "issued" ? `Karobar invoice for ${periodLabel(invoice.periodKey)}: ${formatRs(invoice.total)}` : `Karobar invoice ${invoice.invoiceNumber} is overdue`,
      body:
        kind === "issued"
          ? `Invoice ${invoice.invoiceNumber}. Please pay by ${formatDate(invoice.dueAt)} — payment details are under Settings → Plan & billing.`
          : `${formatRs(due)} was due on ${formatDate(invoice.dueAt)}. Payment details are under Settings → Plan & billing.`,
      link: "/dashboard/settings?tab=billing",
      priority: kind === "overdue" ? "high" : "normal",
      dedupeKey: `invoice:${kind}:${invoice._id.toString()}`,
      data: { invoiceId: invoice._id.toString(), invoiceNumber: invoice.invoiceNumber },
    });
  } catch (error) {
    if (process.env.NODE_ENV !== "test") console.error("[billing] invoice notification failed:", error instanceof Error ? error.message : error);
  }
}

/** Marks issued / partly paid invoices past their due date as overdue. */
export async function markOverdueInvoices(now = new Date()): Promise<number> {
  await connectDB();
  const due = await Invoice.find({ status: { $in: ["issued", "partially_paid"] }, dueAt: { $lt: now } }, { sellerId: 1, invoiceNumber: 1, periodKey: 1, total: 1, amountPaid: 1, dueAt: 1, status: 1 }).lean<IInvoice[]>();
  let marked = 0;
  for (const inv of due) {
    const res = await Invoice.updateOne({ _id: inv._id, status: inv.status }, { $set: { status: "overdue" } });
    if (res.modifiedCount !== 1) continue;
    marked++;
    await tellSeller(inv, "overdue");
  }
  return marked;
}

/**
 * Issues every seller's invoice for a finished month (idempotent: sellers already billed and
 * sellers with nothing to bill are skipped).
 */
export async function issueMonth(periodKey: string, options: { adminId?: Types.ObjectId | null; now?: Date } = {}) {
  await connectDB();
  const now = options.now ?? new Date();
  assertBillable(periodKey, now);
  const bills = await computeAllBills(periodKey);
  const billed = new Set((await Invoice.find({ periodKey, status: { $ne: "void" } }, { sellerId: 1 }).lean()).map((i) => i.sellerId.toString()));
  const issued: string[] = [];
  let skipped = 0;
  for (const [sellerId, bill] of bills) {
    if (billed.has(sellerId) || bill.total <= 0) {
      skipped++;
      continue;
    }
    try {
      const inv = await issueInvoice(new Types.ObjectId(sellerId), periodKey, { adminId: options.adminId, now, bill });
      issued.push(inv.invoiceNumber);
    } catch (error) {
      if (error instanceof HttpError && (error.code === "ALREADY_INVOICED" || error.code === "NOTHING_TO_BILL" || error.status === 404)) skipped++;
      else if ((error as { code?: number }).code === 11000) skipped++;
      else throw error;
    }
  }
  return { periodKey, issued, skipped };
}

export interface PaymentInput {
  amount: number;
  method: BillingPaymentMethod;
  reference?: string | null;
  paidAt?: Date | null;
}

/** Records a payment on an invoice; paid in full → linked charges are paid too. */
export async function recordInvoicePayment(invoiceId: Types.ObjectId, input: PaymentInput, adminId: Types.ObjectId): Promise<IInvoice> {
  await connectDB();
  return withTxn(async (session) => {
    const invoice = await Invoice.findById(invoiceId).session(session);
    if (!invoice) throw notFound("Invoice not found");
    if (invoice.status === "void") throw conflict("This invoice is void.", "INVOICE_VOID");
    if (invoice.status === "paid") throw conflict("This invoice is already paid.", "INVOICE_PAID");
    const remaining = invoice.total - invoice.amountPaid;
    if (input.amount > remaining) throw badRequest(`Only Rs ${remaining.toLocaleString("en-US")} is left to pay.`, { amount: [`At most ${remaining}`] });
    const at = input.paidAt ?? new Date();
    invoice.payments.push({ amount: input.amount, at, method: input.method, reference: input.reference ?? null, recordedBy: adminId });
    invoice.amountPaid += input.amount;
    const full = invoice.amountPaid >= invoice.total;
    invoice.status = full ? "paid" : "partially_paid";
    if (full) invoice.paidAt = at;
    await invoice.save({ session });

    if (full) {
      await Charge.updateMany(
        { invoiceId: invoice._id, status: "pending" },
        { $set: { status: "paid", paidAt: at, method: input.method, reference: input.reference ?? invoice.invoiceNumber } },
        { session }
      );
    }
    if (input.method === "payout_deduction") {
      await LedgerEntry.create(
        [
          {
            sellerId: invoice.sellerId,
            type: "platform_fee",
            direction: "debit",
            amount: input.amount,
            status: "settled",
            invoiceId: invoice._id,
            reference: invoice.invoiceNumber,
            description: `Karobar fee — ${invoice.invoiceNumber} (${periodLabel(invoice.periodKey)})`,
            occurredAt: at,
            settledAt: at,
            createdBy: { type: "admin", id: adminId },
          },
        ],
        { session }
      );
    }
    return invoice.toObject() as IInvoice;
  });
}

/** Voids an unpaid invoice; its manual charges go back to pending (billed next time). */
export async function voidInvoice(invoiceId: Types.ObjectId, reason: string): Promise<IInvoice> {
  await connectDB();
  return withTxn(async (session) => {
    const invoice = await Invoice.findById(invoiceId).session(session);
    if (!invoice) throw notFound("Invoice not found");
    if (invoice.status === "void") throw conflict("This invoice is already void.", "INVOICE_VOID");
    if (invoice.amountPaid > 0) throw conflict("Payments were recorded on this invoice, so it can't be voided.", "INVOICE_HAS_PAYMENTS");
    invoice.status = "void";
    invoice.voidedAt = new Date();
    invoice.voidReason = reason;
    await invoice.save({ session });
    await Charge.updateMany({ invoiceId: invoice._id, status: "pending" }, { $set: { invoiceId: null } }, { session });
    return invoice.toObject() as IInvoice;
  });
}

/** Amount still owed on an invoice (0 for paid / void). */
export function invoiceBalance(inv: Pick<IInvoice, "status" | "total" | "amountPaid">): number {
  return inv.status === "void" || inv.status === "paid" ? 0 : Math.max(0, inv.total - inv.amountPaid);
}

export interface InvoiceDTO {
  id: string;
  sellerId: string;
  invoiceNumber: string;
  periodKey: string;
  periodLabel: string;
  lines: { type: string; description: string; quantity: number; unitAmount: number; amount: number; chargeId: string | null }[];
  total: number;
  amountPaid: number;
  balance: number;
  status: string;
  issuedAt: string | null;
  dueAt: string | null;
  paidAt: string | null;
  payments: { amount: number; at: string; method: string; reference: string | null }[];
  voidedAt: string | null;
  voidReason: string | null;
  createdAt: string;
}

/** Seller-safe shape (no usage numbers, no shipping margin). */
export function serializeInvoice(inv: IInvoice): InvoiceDTO {
  return {
    id: inv._id.toString(),
    sellerId: inv.sellerId.toString(),
    invoiceNumber: inv.invoiceNumber,
    periodKey: inv.periodKey,
    periodLabel: periodLabel(inv.periodKey),
    lines: inv.lines.map((l) => ({ type: l.type, description: l.description, quantity: l.quantity, unitAmount: l.unitAmount, amount: l.amount, chargeId: l.chargeId?.toString() ?? null })),
    total: inv.total,
    amountPaid: inv.amountPaid,
    balance: invoiceBalance(inv),
    status: inv.status,
    issuedAt: inv.issuedAt?.toISOString() ?? null,
    dueAt: inv.dueAt?.toISOString() ?? null,
    paidAt: inv.paidAt?.toISOString() ?? null,
    payments: (inv.payments ?? []).map((p) => ({ amount: p.amount, at: p.at.toISOString(), method: p.method, reference: p.reference ?? null })),
    voidedAt: inv.voidedAt?.toISOString() ?? null,
    voidReason: inv.voidReason ?? null,
    createdAt: inv.createdAt.toISOString(),
  };
}

/** Admin shape: + usage (incl. the hidden shipping margin) and the plan used. */
export function serializeInvoiceAdmin(inv: IInvoice) {
  return { ...serializeInvoice(inv), usage: inv.usage ?? null, planSnapshot: inv.planSnapshot ?? null };
}
export type AdminInvoiceDTO = ReturnType<typeof serializeInvoiceAdmin>;
