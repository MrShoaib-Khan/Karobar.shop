/** Shared fixtures for the Phase 3 integration tests (Shipping × Payments × Returns). */
import type { Types } from "mongoose";

import type { ShipmentStatus } from "@/constants/couriers";
import { Order } from "@/models/Order";
import { Product } from "@/models/Product";
import { LedgerEntry } from "@/models/LedgerEntry";
import { createOrder, transitionOrder } from "@/services/orders";
import { makeProduct, orderInput } from "@/services/orders/test-fixtures";
import { signTrackSession, submitReturnRequest } from "@/services/returns";
import { pngFile, uniquePhone } from "@/services/returns/test-fixtures";
import { advanceMockShipment, bookShipment } from "@/services/shipping";
import { shippingSeller } from "@/services/shipping/test-fixtures";
import type { CreateOrderInput } from "@/validators/orders";

export type Courier = "tcs" | "leopards" | "mnp" | "postex" | "trax";
export const DAY = 86_400_000;

let ipSeq = 0;
export const ip = () => `10.9.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`;

export const stockOf = async (id: Types.ObjectId) => (await Product.findById(id).lean())!.stockQuantity;
export const tokenOf = async (orderId: string) => (await Order.findById(orderId).lean())!.publicToken;
export const ledgerOf = (orderId: string) => LedgerEntry.find({ orderId }).sort({ createdAt: 1 }).lean();

/** A seller with a pickup address and two products (Rs 3,000 suit ×2, Rs 1,500 dupatta ×1) in a confirmed order. */
export async function confirmedTwoLineOrder(opts: { paymentMethod?: CreateOrderInput["paymentMethod"]; phone?: string; seller?: Awaited<ReturnType<typeof shippingSeller>> } = {}) {
  const seller = opts.seller ?? (await shippingSeller());
  const suit = await makeProduct(seller.sellerId, { name: "Lawn suit", price: 3000, stockQuantity: 10, weightGrams: 600 });
  const dupatta = await makeProduct(seller.sellerId, { name: "Dupatta", price: 1500, stockQuantity: 10, weightGrams: 300 });
  const order = await createOrder(
    seller.sellerId,
    orderInput(
      [
        { productId: suit._id.toString(), quantity: 2 },
        { productId: dupatta._id.toString(), quantity: 1 },
      ],
      {
        paymentMethod: opts.paymentMethod ?? "cod",
        customer: { name: "Sana Malik", phone: opts.phone ?? uniquePhone() },
        shippingAddress: { line1: "House 5, Street 2", area: "Clifton", city: "Karachi", province: "Sindh" },
      }
    ),
    seller.actor
  );
  await transitionOrder(seller.sellerId, order.id, "confirmed", seller.actor);
  return { ...seller, order, suit: suit._id, dupatta: dupatta._id };
}

export async function walk(sellerId: Types.ObjectId, shipmentId: string, ...steps: ShipmentStatus[]) {
  for (const to of steps) await advanceMockShipment(sellerId, shipmentId, { to });
}

export async function shippedOrder(opts: { courier?: Courier; paymentMethod?: CreateOrderInput["paymentMethod"]; seller?: Awaited<ReturnType<typeof shippingSeller>> } = {}) {
  const base = await confirmedTwoLineOrder(opts);
  const shipment = await bookShipment(base.sellerId, { orderId: base.order.id, ...(opts.courier ? { courier: opts.courier } : {}) }, base.actor);
  await walk(base.sellerId, shipment.id, "picked_up", "in_transit", "out_for_delivery");
  return { ...base, shipment };
}

export async function customerReturn(orderId: string, body: Parameters<typeof submitReturnRequest>[1]) {
  return submitReturnRequest(await tokenOf(orderId), body, [pngFile()], { sessionCookie: signTrackSession(orderId), ip: ip() });
}

