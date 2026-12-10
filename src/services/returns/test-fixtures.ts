/** Fixtures for returns / refunds / risk tests. */
import type { Types } from "mongoose";

import type { PaymentMethod } from "@/constants/payments";
import { Order } from "@/models/Order";
import { createTestSeller } from "@/test/helpers";
import type { OrderDTO } from "@/types/order";

import { createOrder, transitionOrder } from "../orders";
import { makeProduct, orderInput, sellerActor } from "../orders/test-fixtures";

let phoneSeq = 0;
/** A different customer phone per call (OTP limits are per phone). */
export function uniquePhone(): string {
  phoneSeq += 1;
  return `0300 ${String(4000000 + ((Date.now() + phoneSeq * 7919) % 5000000)).padStart(7, "0")}`;
}

export async function setupSeller() {
  const { user, cookie } = await createTestSeller();
  return { sellerId: user._id as Types.ObjectId, actor: sellerActor(user._id), cookie };
}

export const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
export const pngFile = (name = "photo.png") => new File([PNG], name, { type: "image/png" });

export interface OrderSetup {
  order: OrderDTO;
  products: Types.ObjectId[];
  phone: string;
}

/**
 * An order with two lines (2 × Rs 3000 + 1 × Rs 1500 by default), moved to `upTo`.
 * Prepaid orders are marked paid in full (what Phase 3B does when a payment is verified).
 */
export async function placeOrder(
  sellerId: Types.ObjectId,
  options: { paymentMethod?: PaymentMethod; upTo?: "pending" | "confirmed" | "shipped" | "delivered"; phone?: string; shippingFee?: number; deliveredAt?: Date } = {}
): Promise<OrderSetup> {
  const a = await makeProduct(sellerId, { name: "Lawn suit", price: 3000, stockQuantity: 10 });
  const b = await makeProduct(sellerId, { name: "Dupatta", price: 1500, stockQuantity: 10 });
  const phone = options.phone ?? uniquePhone();
  const actor = sellerActor(sellerId);
  let order = await createOrder(
    sellerId,
    orderInput(
      [
        { productId: a._id.toString(), quantity: 2 },
        { productId: b._id.toString(), quantity: 1 },
      ],
      { paymentMethod: options.paymentMethod ?? "cod", shippingFee: options.shippingFee ?? 0, customer: { name: "Sana Malik", phone } }
    ),
    actor
  );
  if (order.paymentMethod !== "cod") {
    await Order.updateOne({ _id: order.id }, { $set: { amountPaid: order.total, paymentStatus: "paid" } });
  }
  const path = ["confirmed", "processing", "shipped", "delivered"] as const;
  const stop = options.upTo ?? "delivered";
  if (stop !== "pending") {
    for (const to of path) {
      order = await transitionOrder(sellerId, order.id, to, actor);
      if (to === stop) break;
    }
  }
  if (options.deliveredAt) await Order.updateOne({ _id: order.id }, { $set: { deliveredAt: options.deliveredAt } });
  return { order, products: [a._id, b._id], phone };
}
