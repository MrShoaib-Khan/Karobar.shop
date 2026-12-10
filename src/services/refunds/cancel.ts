/**
 * Cancellations with money attached (blueprint Module 8):
 * - cancel before shipping → order cancelled + restocked; prepaid → automatic full refund record;
 * - cancel after shipping → refused with RTO_WARNING unless `acceptRto` (parcel comes back, the
 *   courier charges for it); prepaid → full refund record too.
 */
import type { Actor } from "@/lib/audit";
import { connectDB } from "@/lib/db";
import type { OrderDTO } from "@/types/order";
import type { RefundDTO } from "@/types/returns";

import { runInTransaction } from "../inventory/transaction";
import { cancelOrder } from "../orders";
import { loadSellerOrder, type Oid, type ServiceOptions } from "../returns/common";

import { createRefund, refundBalance } from ".";

export async function cancelOrderWithRefund(
  sellerId: Oid,
  orderId: string,
  actor: Actor,
  options: ServiceOptions & { reason?: string; acceptRto?: boolean } = {}
): Promise<{ order: OrderDTO; refund: RefundDTO | null }> {
  await connectDB();
  return runInTransaction(async (session) => {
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
}
