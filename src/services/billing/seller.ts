/** The seller's own read-only "Plan & billing" view (no shipping markup — that margin stays hidden). */
import type { Types } from "mongoose";

import { connectDB } from "@/lib/db";
import Charge, { type ICharge } from "@/models/Charge";
import Invoice, { type IInvoice } from "@/models/Invoice";

import { serializeCharges } from "./charges";
import { computeSellerBill } from "./engine";
import { invoiceBalance, serializeInvoice } from "./invoices";
import { paymentInstructions } from "./payment-info";
import { currentPeriodKey, periodLabel } from "./period";
import { activateDuePlans, planAt, planHistory, termsOf, type PlanVersion } from "./plans";

/** Plan terms a seller may see. */
export function sellerPlanView(p: PlanVersion | null) {
  const t = termsOf(p);
  return {
    planType: t.planType,
    commissionPercent: t.commissionPercent,
    monthlyFee: t.monthlyFee,
    aiFeePerOrder: t.aiFeePerOrder,
    freeOrdersPerMonth: t.freeOrdersPerMonth,
    validFrom: p?.validFrom?.toISOString() ?? null,
    validUntil: p?.validUntil?.toISOString() ?? null,
  };
}

export async function getSellerBilling(sellerId: Types.ObjectId, now = new Date()) {
  await connectDB();
  await activateDuePlans(now, sellerId);
  const [history, invoices, charges, thisMonth] = await Promise.all([
    planHistory(sellerId),
    Invoice.find({ sellerId, status: { $ne: "void" } }).sort({ issuedAt: -1, createdAt: -1 }).limit(24).lean<IInvoice[]>(),
    Charge.find({ sellerId, status: "pending", invoiceId: null }).sort({ dueDate: 1, createdAt: 1 }).lean<ICharge[]>(),
    computeSellerBill(sellerId, currentPeriodKey(now)),
  ]);
  const current = planAt(history, now);
  const upcoming = history.find((p) => p.scheduled && !p.cancelledAt && p.validFrom > now) ?? null;
  const openInvoices = invoices.reduce((sum, i) => sum + invoiceBalance(i), 0);
  const openCharges = charges.reduce((sum, c) => sum + c.amount, 0);
  return {
    plan: sellerPlanView(current),
    upcomingPlan: upcoming ? sellerPlanView(upcoming) : null,
    thisMonth: { periodLabel: periodLabel(currentPeriodKey(now)), estimate: thisMonth.total, lines: thisMonth.lines.map((l) => ({ description: l.description, amount: l.amount })) },
    balanceDue: openInvoices + openCharges,
    invoices: invoices.map(serializeInvoice),
    charges: (await serializeCharges(charges, now)).map((c) => ({ id: c.id, description: c.description, amount: c.amount, dueDate: c.dueDate, periodLabel: c.periodLabel, overdue: c.overdue })),
    howToPay: paymentInstructions(),
  };
}
export type SellerBillingDTO = Awaited<ReturnType<typeof getSellerBilling>>;
