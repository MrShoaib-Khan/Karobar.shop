/**
 * Manual charges the admin raises against a seller: one-off or monthly. Pending charges are
 * added to the next invoice, or settled directly here (mark paid / waive / cancel).
 * Monthly charges: the first charge is the series; the cron adds a copy for each new month.
 */
import { Types } from "mongoose";

import { conflict, notFound } from "@/lib/api/errors";
import { connectDB } from "@/lib/db";
import Charge, { type ChargeFrequency, type ICharge } from "@/models/Charge";
import Invoice from "@/models/Invoice";
import User from "@/models/User";

import type { BillingPaymentMethod } from "./labels";
import { currentPeriodKey, periodKeyOf, periodLabel, pkDayOfMonth, sameDayIn } from "./period";

export interface ChargeInput {
  description: string;
  amount: number;
  dueDate?: Date | null;
  frequency: ChargeFrequency;
  notes?: string | null;
}

export async function createCharge(sellerId: Types.ObjectId, input: ChargeInput, adminId: Types.ObjectId, now = new Date()): Promise<ICharge> {
  await connectDB();
  const seller = await User.findOne({ _id: sellerId, role: "seller" }).select("_id deletedAt").lean();
  if (!seller) throw notFound("Seller not found");
  const monthly = input.frequency === "monthly";
  const charge = await Charge.create({
    sellerId,
    description: input.description,
    amount: input.amount,
    dueDate: input.dueDate ?? null,
    frequency: input.frequency,
    recurringActive: monthly,
    periodKey: monthly ? periodKeyOf(input.dueDate ?? now) : null,
    notes: input.notes ?? undefined,
    createdBy: adminId,
  });
  return charge.toObject() as ICharge;
}

async function pendingCharge(id: Types.ObjectId) {
  const charge = await Charge.findById(id);
  if (!charge) throw notFound("Charge not found");
  if (charge.status !== "pending") throw conflict(`This charge is already ${charge.status}.`, "CHARGE_CLOSED");
  if (charge.invoiceId) {
    const inv = await Invoice.findById(charge.invoiceId).select("invoiceNumber status").lean();
    if (inv && inv.status !== "void") throw conflict(`This charge is on invoice ${inv.invoiceNumber}. Record the payment on the invoice instead.`, "CHARGE_INVOICED");
  }
  return charge;
}

export async function markChargePaid(
  id: Types.ObjectId,
  input: { method: BillingPaymentMethod; reference?: string | null; paidAt?: Date | null }
): Promise<{ before: ICharge; after: ICharge }> {
  await connectDB();
  const charge = await pendingCharge(id);
  const before = charge.toObject() as ICharge;
  charge.status = "paid";
  charge.method = input.method;
  charge.reference = input.reference ?? null;
  charge.paidAt = input.paidAt ?? new Date();
  await charge.save();
  return { before, after: charge.toObject() as ICharge };
}

export async function waiveCharge(id: Types.ObjectId, reason: string): Promise<{ before: ICharge; after: ICharge }> {
  await connectDB();
  const charge = await pendingCharge(id);
  const before = charge.toObject() as ICharge;
  charge.status = "waived";
  charge.waivedAt = new Date();
  charge.waivedReason = reason;
  charge.invoiceId = null;
  await charge.save();
  return { before, after: charge.toObject() as ICharge };
}

/** Cancels a pending charge. Cancelling a monthly series' charge also stops the repeat. */
export async function cancelCharge(id: Types.ObjectId): Promise<{ before: ICharge; after: ICharge }> {
  await connectDB();
  const charge = await pendingCharge(id);
  const before = charge.toObject() as ICharge;
  charge.status = "cancelled";
  charge.cancelledAt = new Date();
  charge.invoiceId = null;
  await charge.save();
  if (charge.frequency === "monthly") await Charge.updateOne({ _id: charge.parentChargeId ?? charge._id }, { $set: { recurringActive: false } });
  return { before, after: charge.toObject() as ICharge };
}

/** Stops a monthly charge from repeating (charges already made stay). */
export async function stopRecurringCharge(id: Types.ObjectId): Promise<ICharge> {
  await connectDB();
  const charge = await Charge.findById(id).lean<ICharge>();
  if (!charge) throw notFound("Charge not found");
  if (charge.frequency !== "monthly") throw conflict("This is a one-off charge.", "NOT_RECURRING");
  const root = await Charge.findOneAndUpdate({ _id: charge.parentChargeId ?? charge._id }, { $set: { recurringActive: false } }, { returnDocument: "after" }).lean<ICharge>();
  return root!;
}

/** Adds this month's copy of every active monthly charge (idempotent). */
export async function generateRecurringCharges(now = new Date()): Promise<{ created: number; periodKey: string }> {
  await connectDB();
  const periodKey = currentPeriodKey(now);
  const roots = await Charge.find({ frequency: "monthly", recurringActive: true, parentChargeId: null }).lean<ICharge[]>();
  let created = 0;
  for (const root of roots) {
    if (!root.periodKey || root.periodKey >= periodKey) continue;
    const seller = await User.findOne({ _id: root.sellerId, role: "seller", deletedAt: null }).select("_id").lean();
    if (!seller) continue;
    const day = pkDayOfMonth(root.dueDate ?? root.createdAt);
    try {
      const res = await Charge.updateOne(
        { parentChargeId: root._id, periodKey },
        {
          $setOnInsert: {
            sellerId: root.sellerId,
            description: root.description,
            amount: root.amount,
            dueDate: sameDayIn(periodKey, day),
            status: "pending",
            frequency: "monthly",
            recurringActive: false,
            parentChargeId: root._id,
            periodKey,
            notes: root.notes,
            createdBy: root.createdBy,
          },
        },
        { upsert: true }
      );
      created += res.upsertedCount;
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
    }
  }
  return { created, periodKey };
}

export interface ChargeDTO {
  id: string;
  sellerId: string;
  description: string;
  amount: number;
  dueDate: string | null;
  status: string;
  frequency: ChargeFrequency;
  repeating: boolean;
  periodLabel: string | null;
  paidAt: string | null;
  method: string | null;
  reference: string | null;
  invoiceId: string | null;
  waivedReason: string | null;
  notes: string | null;
  overdue: boolean;
  createdAt: string;
}

export function serializeCharge(c: ICharge, rootActive?: boolean, now = new Date()): ChargeDTO {
  return {
    id: c._id.toString(),
    sellerId: c.sellerId.toString(),
    description: c.description,
    amount: c.amount,
    dueDate: c.dueDate?.toISOString() ?? null,
    status: c.status,
    frequency: c.frequency ?? "one_off",
    repeating: c.frequency === "monthly" && (rootActive ?? Boolean(c.recurringActive)),
    periodLabel: c.periodKey ? periodLabel(c.periodKey, true) : null,
    paidAt: c.paidAt?.toISOString() ?? null,
    method: c.method ?? null,
    reference: c.reference ?? null,
    invoiceId: c.invoiceId?.toString() ?? null,
    waivedReason: c.waivedReason ?? null,
    notes: c.notes ?? null,
    overdue: c.status === "pending" && !c.invoiceId && Boolean(c.dueDate && c.dueDate < now),
    createdAt: c.createdAt.toISOString(),
  };
}

/** Serializes charges, resolving whether each monthly series still repeats. */
export async function serializeCharges(rows: ICharge[], now = new Date()): Promise<ChargeDTO[]> {
  const rootIds = [...new Set(rows.filter((c) => c.frequency === "monthly").map((c) => (c.parentChargeId ?? c._id).toString()))];
  const roots = rootIds.length ? await Charge.find({ _id: { $in: rootIds.map((id) => new Types.ObjectId(id)) } }, { recurringActive: 1 }).lean() : [];
  const active = new Map(roots.map((r) => [r._id.toString(), Boolean(r.recurringActive)]));
  return rows.map((c) => serializeCharge(c, c.frequency === "monthly" ? active.get((c.parentChargeId ?? c._id).toString()) : false, now));
}
