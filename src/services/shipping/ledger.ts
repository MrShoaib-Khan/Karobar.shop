/**
 * Shipping money in the seller ledger (integer PKR, idempotent per shipment + type):
 *  - shipping_charge (debit) when booked; cancelled with the booking
 *  - cod_expected (credit, pending, dueAt = delivered + courier payout cycle) when a COD parcel is delivered
 *  - return_charge (debit) on return to origin (courier's % of the forward charge; PostEx 0 → no entry)
 *  - weight_adjustment (debit) when the courier billed more weight than declared
 * Phase 3B settles cod_expected → cod_received.
 */
import type { ClientSession } from "mongoose";

import { courierName } from "@/constants/couriers";
import type { LedgerEntryType } from "@/constants/ledger";
import { LedgerEntry } from "@/models/LedgerEntry";
import type { IShipment } from "@/models/Shipment";
import type { IActor } from "@/models/shared";

const SYSTEM: IActor = { type: "system", id: null };
const DAY = 86_400_000;

function base(s: IShipment, type: LedgerEntryType) {
  return { sellerId: s.sellerId, orderId: s.orderId, shipmentId: s._id, courier: s.courier ?? null, reference: s.trackingNumber ?? null, type };
}

async function exists(s: IShipment, type: LedgerEntryType, session: ClientSession) {
  return Boolean(await LedgerEntry.exists({ shipmentId: s._id, type, status: { $ne: "cancelled" } }).session(session));
}

const label = (s: IShipment) => `${s.orderNumber ?? "Order"} · ${s.courier ? courierName(s.courier) : "Courier"} ${s.trackingNumber ?? ""}`.trim();

export async function recordShippingCharge(s: IShipment, session: ClientSession, createdBy: IActor = SYSTEM, at = new Date()): Promise<void> {
  if (!s.shippingCharge || (await exists(s, "shipping_charge", session))) return;
  await LedgerEntry.create([{ ...base(s, "shipping_charge"), direction: "debit", amount: s.shippingCharge, status: "settled", description: `Shipping — ${label(s)}`, occurredAt: at, createdBy }], { session });
}

/** Booking cancelled before pickup: the shipping charge no longer applies. */
export async function cancelShippingCharge(s: IShipment, session: ClientSession): Promise<void> {
  await LedgerEntry.updateMany({ shipmentId: s._id, type: "shipping_charge", status: { $ne: "cancelled" } }, { $set: { status: "cancelled" } }, { session });
}

/** Parcel details changed before pickup: the shipping charge follows the new price. */
export async function updateShippingCharge(s: IShipment, session: ClientSession): Promise<void> {
  await LedgerEntry.updateMany({ shipmentId: s._id, type: "shipping_charge", status: { $ne: "cancelled" } }, { $set: { amount: s.shippingCharge, reference: s.trackingNumber ?? null } }, { session });
}

export function codDueDate(deliveredAt: Date, payoutCycleDays: number): Date {
  return new Date(deliveredAt.getTime() + payoutCycleDays * DAY);
}

export async function recordCodExpected(s: IShipment, deliveredAt: Date, payoutCycleDays: number, session: ClientSession): Promise<Date | null> {
  if (!s.codAmount || s.codAmount <= 0) return null;
  const dueAt = codDueDate(deliveredAt, payoutCycleDays);
  if (await exists(s, "cod_expected", session)) return dueAt;
  await LedgerEntry.create(
    [{ ...base(s, "cod_expected"), direction: "credit", amount: s.codAmount, status: "pending", dueAt, description: `Cash collected by ${label(s)}`, occurredAt: deliveredAt, createdBy: SYSTEM, metadata: { payoutCycleDays } }],
    { session }
  );
  return dueAt;
}

/** Return-to-origin charge: `percent` of the forward shipping charge (0 → nothing recorded). */
export async function recordReturnCharge(s: IShipment, percent: number, session: ClientSession, at = new Date()): Promise<number> {
  const amount = Math.round(((s.shippingCharge ?? 0) * percent) / 100);
  if (amount <= 0 || (await exists(s, "return_charge", session))) return amount > 0 ? amount : 0;
  await LedgerEntry.create(
    [{ ...base(s, "return_charge"), direction: "debit", amount, status: "settled", description: `Parcel returned — ${label(s)}`, occurredAt: at, createdBy: SYSTEM, metadata: { percent } }],
    { session }
  );
  return amount;
}

export async function recordWeightAdjustment(s: IShipment, amount: number, billedWeightGrams: number, session: ClientSession, at = new Date()): Promise<void> {
  if (amount <= 0 || (await exists(s, "weight_adjustment", session))) return;
  await LedgerEntry.create(
    [
      {
        ...base(s, "weight_adjustment"),
        direction: "debit",
        amount,
        status: "settled",
        description: `Courier weighed ${(billedWeightGrams / 1000).toFixed(1)} kg (declared ${(s.declaredWeightGrams / 1000).toFixed(1)} kg) — ${label(s)}`,
        occurredAt: at,
        createdBy: SYSTEM,
        metadata: { declaredWeightGrams: s.declaredWeightGrams, chargeableWeightGrams: s.chargeableWeightGrams, billedWeightGrams },
      },
    ],
    { session }
  );
}
