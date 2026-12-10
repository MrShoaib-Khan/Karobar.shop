/**
 * Cash on delivery — the one money rule shared by Shipping, Payments and Returns:
 *
 *   **The customer has paid when the parcel is delivered; the seller has the money when the
 *   courier pays it out.**
 *
 * - Delivered (courier event or "Mark delivered") → the cash the rider collected is recorded on
 *   the order as a payment (`amountPaid`, `paymentStatus: paid`). That is what the customer
 *   paid, so it is also the refund limit (`refundBalance` = amountPaid − refunded − pending,
 *   the same for COD and prepaid orders).
 * - Courier parcel → the ledger gets `cod_expected` (pending, due delivered + payout cycle): the
 *   courier owes it. A courier remittance settles it into `cod_received`; only then does it count
 *   in the ledger's "money in" / net payable. Order payment status doesn't change on remittance.
 * - Self delivery (no courier booking) → the seller collected the cash: `cod_received` at once.
 * - Refused / returned to sender → nothing was paid: no payment, nothing to refund; the shipping
 *   and return charges stay in the ledger as money out.
 * - A refund (even before the courier remits) is money out of the seller's pocket when it is
 *   paid: a `refund` debit, order → partially_refunded / refunded.
 */
import type { ClientSession, Types } from "mongoose";

import { COURIER_INFO } from "@/constants/couriers";
import type { Actor } from "@/lib/audit";
import type { IOrder } from "@/models/Order";
import { Shipment, type IShipment } from "@/models/Shipment";

import { oid } from "../ledger/entries";
import { recordCodExpected } from "../shipping/ledger";
import { getRateCard } from "../shipping/rate-cards";

import { recordPayment } from "./record";

/**
 * Records the cash collected on delivery of a COD order (called by the order service when an
 * order becomes `delivered`, inside its transaction). Idempotent: nothing happens when nothing
 * is due, and the courier's `cod_expected` entry is written once per shipment.
 */
export async function recordCodOnDelivery(
  sellerId: Types.ObjectId | string,
  order: Pick<IOrder, "_id" | "paymentMethod" | "total" | "amountPaid" | "shipmentId">,
  deliveredAt: Date,
  actor: Actor,
  session: ClientSession
): Promise<void> {
  if (order.paymentMethod !== "cod") return;
  const due = Math.max(0, order.total - (order.amountPaid ?? 0));
  if (due <= 0) return;

  const found = order.shipmentId ? await Shipment.findOne({ _id: order.shipmentId, sellerId: oid(sellerId) }, null, { session }).lean<IShipment>() : null;
  const shipment = found && found.mode !== "self" && found.courier ? found : null;

  if (shipment) {
    // The rider collected what the parcel said (the seller may have changed it when booking).
    const collected = Math.max(0, shipment.codAmount ?? 0);
    if (collected <= 0) return;
    const card = shipment.courier ? await getRateCard(shipment.courier) : null;
    const payoutDays = card?.payoutCycleDays ?? (shipment.courier ? COURIER_INFO[shipment.courier].payoutCycleDays : 10);
    const dueAt = await recordCodExpected(shipment, deliveredAt, payoutDays, session);
    if (dueAt) await Shipment.updateOne({ _id: shipment._id, "codRemittance.status": { $ne: "remitted" } }, { $set: { "codRemittance.status": "pending", "codRemittance.expectedAt": dueAt } }, { session });
    await recordPayment(
      sellerId,
      order._id,
      { amount: collected, method: "cod", reference: shipment.trackingNumber ?? null, provider: shipment.courier ?? "courier" },
      actor,
      // The courier still owes the money: `cod_expected` (above) is its ledger entry until remitted.
      { session, skipLedger: true, notify: false, now: deliveredAt }
    );
    return;
  }

  // Self delivery: the seller (or their rider) has the cash now.
  await recordPayment(sellerId, order._id, { amount: due, method: "cod", provider: "cash", reference: null }, actor, { session, notify: false, now: deliveredAt });
}
