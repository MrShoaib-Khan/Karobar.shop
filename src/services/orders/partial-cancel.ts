/**
 * Partial order cancellation (blueprint Module 8): before pickup, remove some items or lower
 * quantities, recalculate totals, put the stock back and — for prepaid orders — record a refund
 * for what was paid above the new total. After pickup → 409 ORDER_LOCKED (cancel the whole order
 * with return charges instead).
 */
import { HttpError, badRequest } from "@/lib/api";
import { isBeforePickup } from "@/constants/orders";
import type { Actor } from "@/lib/audit";
import { connectDB } from "@/lib/db";
import { Order, type IOrder } from "@/models/Order";
import type { OrderDTO } from "@/types/order";
import type { RefundDTO } from "@/types/returns";
import { partialCancelSchema, type PartialCancelInput } from "@/validators/returns";

import { refreshCustomerStats } from "../customers";
import { releaseStock } from "../inventory";
import { runInTransaction } from "../inventory/transaction";
import { createRefund, refundBalance } from "../refunds";
import { audit, loadSellerOrder, oid, type Oid, type ServiceOptions } from "../returns/common";

import { COURIER_BOOKED_MESSAGE, ORDER_ERROR_CODES, ORDER_LOCKED_MESSAGE } from ".";
import { itemLabel } from "./format";
import { toOrderDTO } from "./serialize";

export interface PartialCancelResult {
  order: OrderDTO;
  /** Refund recorded for a prepaid order (pending until the seller pays it). */
  refund: RefundDTO | null;
  /** Integer PKR the order total went down by. */
  reducedBy: number;
}

export async function partialCancelOrder(sellerId: Oid, orderId: string, input: PartialCancelInput, actor: Actor, options: ServiceOptions = {}): Promise<PartialCancelResult> {
  const data = partialCancelSchema.parse(input);
  await connectDB();

  return runInTransaction(async (session) => {
    const order = await loadSellerOrder(sellerId, orderId, session);
    if (order.status === "cancelled" || order.status === "returned") {
      throw new HttpError(409, "This order is already closed.", { code: ORDER_ERROR_CODES.INVALID_TRANSITION });
    }
    if (!isBeforePickup(order)) {
      throw new HttpError(409, `${ORDER_LOCKED_MESSAGE}. Cancel the whole order instead (the courier charges for the return).`, { code: ORDER_ERROR_CODES.ORDER_LOCKED });
    }
    // The booked parcel would still ask the rider to collect the old total.
    if (order.shipmentId) throw new HttpError(409, COURIER_BOOKED_MESSAGE, { code: ORDER_ERROR_CODES.COURIER_BOOKED });

    // Combine repeated lines, then check every quantity against the order.
    const wanted = new Map<string, number>();
    for (const it of data.items) wanted.set(it.orderItemId, (wanted.get(it.orderItemId) ?? 0) + it.quantity);
    const byId = new Map(order.items.map((i) => [i._id.toString(), i]));
    const errors: Record<string, string[]> = {};
    data.items.forEach((it, index) => {
      const line = byId.get(it.orderItemId);
      if (!line) errors[`items.${index}.orderItemId`] = ["Not on this order"];
      else if ((wanted.get(it.orderItemId) ?? 0) > line.quantity) errors[`items.${index}.quantity`] = [`Only ${line.quantity} on this order`];
    });
    if (Object.keys(errors).length) throw badRequest(Object.values(errors)[0][0], errors, "VALIDATION_ERROR");

    const remaining = order.items
      .map((line) => {
        const cut = wanted.get(line._id.toString()) ?? 0;
        const quantity = line.quantity - cut;
        return { ...line, quantity, lineTotal: line.unitPrice * quantity, cancelledQuantity: (line.cancelledQuantity ?? 0) + cut };
      })
      .filter((line) => line.quantity > 0);
    if (!remaining.length) {
      throw new HttpError(409, "That's every item on the order — cancel the whole order instead.", { code: "WHOLE_ORDER" });
    }

    const subtotal = remaining.reduce((s, l) => s + l.lineTotal, 0);
    const discount = Math.min(order.discount ?? 0, subtotal + (order.shippingFee ?? 0));
    const total = subtotal + (order.shippingFee ?? 0) - discount;
    const reducedBy = order.total - total;

    const cancelledLines = order.items.filter((l) => wanted.has(l._id.toString())).map((l) => ({ productId: l.productId, quantity: wanted.get(l._id.toString())!, name: l.name, variantSelection: l.variantSelection }));
    if (order.stockReserved) await releaseStock(sellerId, cancelledLines, { session });

    const summary = cancelledLines.map((l) => `${l.quantity}× ${itemLabel(l)}`).join(", ");
    const res = await Order.updateOne(
      { _id: order._id, sellerId: oid(sellerId), status: order.status, pickedUpAt: null, total: order.total },
      {
        $set: { items: remaining, subtotal, discount, total },
        $push: {
          auditLog: audit(
            actor,
            "order.partially_cancelled",
            { items: { from: order.items.map((i) => `${i.quantity}× ${itemLabel(i)}`).join(", "), to: remaining.map((i) => `${i.quantity}× ${itemLabel(i)}`).join(", ") }, total: { from: order.total, to: total } },
            `Cancelled ${summary}${data.reason ? ` — ${data.reason}` : ""}`
          ),
        },
      },
      { session, runValidators: true }
    );
    if (!res.matchedCount) throw new HttpError(409, "This order was just changed. Refresh and try again.", { code: ORDER_ERROR_CODES.ORDER_CHANGED });
    await refreshCustomerStats(sellerId, order.customerId, { session });

    const updated = (await Order.findById(order._id, null, { session }).lean<IOrder>())!;

    // Prepaid: the customer paid more than the new total → refund the difference.
    let refund: RefundDTO | null = null;
    if (updated.paymentMethod !== "cod") {
      const balance = await refundBalance(updated, session);
      // paid − refunded − pending − new total
      const excess = balance.refundable - updated.total;
      if (excess > 0) {
        refund = await createRefund(sellerId, updated._id, { amount: excess, method: "original", reason: `Items cancelled: ${summary}` }, actor, {
          session,
          source: "partial_cancellation",
        });
      }
    }

    const fresh = (await Order.findById(order._id, null, { session }).lean<IOrder>())!;
    return { order: toOrderDTO(fresh), refund, reducedBy };
  }, options.session);
}
