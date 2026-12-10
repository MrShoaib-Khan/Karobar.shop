/**
 * Cancellations with money attached (blueprint Module 8):
 * - cancel before shipping → order cancelled + restocked; its courier booking is cancelled at
 *   once (shipping charge cancelled in the ledger); prepaid → automatic full refund record;
 * - cancel after shipping → refused with RTO_WARNING unless `acceptRto` (parcel comes back, the
 *   courier charges for it); prepaid → full refund record too.
 */
import type { Actor } from "@/lib/audit";
import { connectDB } from "@/lib/db";
import type { OrderDTO } from "@/types/order";
import type { RefundDTO } from "@/types/returns";

import { runInTransaction } from "../inventory/transaction";
import { cancelOrder, getOrder } from "../orders";
import { loadSellerOrder, type Oid, type ServiceOptions } from "../returns/common";
import { cancelBookingOfCancelledOrder } from "../shipping/booking";

import { createRefund, refundBalance } from ".";

export async function cancelOrderWithRefund(
  sellerId: Oid,
  orderId: string,
  actor: Actor,
  options: ServiceOptions & { reason?: string; acceptRto?: boolean } = {}
): Promise<{ order: OrderDTO; refund: RefundDTO | null }> {
  await connectDB();
  const result = await runInTransaction(async (session) => {
    const order = await cancelOrder(sellerId, orderId, actor, { reason: options.reason, acceptRto: options.acceptRto, now: options.now, session });
    const doc = await loadSellerOrder(sellerId, order.id, session);
    if (doc.paymentMethod === "cod") return { order, refund: null };
    const { refundable } = await refundBalance(doc, session);
    if (refundable <= 0) return { order, refund: null };
    const refund = await createRefund(
      sellerId,
      doc._id,
      { amount: refundable, method: "original", reason: order.status === "cancelled" ? "Order cancelled" : "Order cancelled after pickup" },
      actor,
      { session, source: "cancellation" }
    );
    return { order, refund };
  }, options.session);

  // The courier is called only after the cancellation is saved (never inside a caller's
  // transaction — the tracking cron cancels those bookings instead).
  if (!options.session && result.order.status === "cancelled") {
    const booking = await cancelBookingOfCancelledOrder(sellerId, result.order.id, actor, { now: options.now });
    if (booking.cancelled) return { ...result, order: await getOrder(sellerId, result.order.id) };
  }
  return result;
}
