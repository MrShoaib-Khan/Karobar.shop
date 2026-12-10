import { expect } from "vitest";

import { LedgerEntry } from "@/models/LedgerEntry";
import { Order } from "@/models/Order";
import { Shipment } from "@/models/Shipment";
import { User } from "@/models/User";
import { bookShipment } from "@/services/shipping";
import { confirmedOrder } from "@/services/shipping/test-fixtures";
import { sellerActor } from "@/services/orders/test-fixtures";

import { defineGuards } from "./registry";

export default defineGuards({
  prefixes: ["shipping", "shipments"],
  async setup(sellerId) {
    await User.updateOne({ _id: sellerId }, { $set: { "businessProfile.city": "Lahore", "businessProfile.address": "Shop 1, Mall Road" } });
    const { order } = await confirmedOrder(sellerId);
    const { order: other } = await confirmedOrder(sellerId);
    const shipment = await bookShipment(sellerId, { orderId: order.id, courier: "leopards" }, sellerActor(sellerId));
    return {
      shipping: {
        params: { orderId: other.id },
        async verifyUnchanged() {
          expect(await Order.findById(other.id).lean()).toMatchObject({ status: "confirmed", shipmentId: null });
        },
      },
      shipments: {
        params: { id: shipment.id },
        async verifyUnchanged() {
          expect(await Shipment.findById(shipment.id).lean()).toMatchObject({ status: "booked", isActive: true, codAmount: 3000, returnAcceptedAt: null });
          expect(await LedgerEntry.countDocuments({ shipmentId: shipment.id })).toBe(1);
        },
      },
    };
  },
  bodies: {
    "shipping/orders/[orderId]": { GET: () => ({}) },
    "shipments/[id]": { GET: () => ({}), PATCH: () => ({ body: { codAmount: 1 } }) },
    "shipments/[id]/cancel": { POST: () => ({ body: {} }) },
    "shipments/[id]/reattempt": { POST: () => ({ body: {} }) },
    "shipments/[id]/accept-return": { POST: () => ({ body: {} }) },
    "shipments/[id]/advance": { POST: () => ({ body: { to: "picked_up" } }) },
    "shipments/[id]/label": { GET: () => ({}) },
  },
});
