import { Types } from "mongoose";
import { expect } from "vitest";

import { CodRemittance } from "@/models/CodRemittance";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { createOrder } from "@/services/orders";
import { makeProduct, orderInput, sellerActor } from "@/services/orders/test-fixtures";

import { defineGuards } from "./registry";

export default defineGuards({
  prefixes: ["payments", "ledger"],
  async setup(sellerId) {
    const product = await makeProduct(sellerId, { name: "Owner's lawn", price: 3000 });
    const order = await createOrder(sellerId, orderInput([{ productId: product._id.toString(), quantity: 1 }], { paymentMethod: "bank_transfer" }), sellerActor(sellerId));
    const payment = await Payment.create({ sellerId, orderId: order.id, method: "bank_transfer", provider: "manual", amount: 3000, claimedAmount: 3000, expectedAmount: 3000, status: "submitted", proof: { reference: "IBFT-1" } });
    const remittance = await CodRemittance.create({
      sellerId,
      courier: "leopards",
      remittedAt: new Date(),
      amount: 900,
      source: "manual",
      lines: [{ result: "short", trackingNumber: "LP1", expected: 1000, received: 900 }],
      openIssues: 1,
      createdBy: { type: "seller", id: sellerId },
    });
    return {
      payments: {
        params: { id: payment._id.toString(), orderId: order.id },
        async verifyUnchanged() {
          expect(await Payment.findById(payment._id).lean()).toMatchObject({ status: "submitted", amount: 3000 });
          expect(await Order.findById(order.id).lean()).toMatchObject({ amountPaid: 0, paymentStatus: "unpaid" });
          expect(await Payment.countDocuments({ orderId: order.id })).toBe(1);
        },
      },
      ledger: {
        params: { id: remittance._id.toString() },
        async verifyUnchanged() {
          const r = await CodRemittance.findById(remittance._id).lean();
          expect(r).toMatchObject({ openIssues: 1 });
          expect(r!.lines[0].resolved).toBe(false);
        },
      },
    };
  },
  bodies: {
    "payments/[id]/approve": { POST: () => ({ body: { amount: 3000 } }) },
    "payments/[id]/reject": { POST: () => ({ body: { reason: "Not received" } }) },
    "payments/orders/[orderId]": { GET: () => ({}), POST: () => ({ body: { amount: 3000, method: "cash", reference: "x" } }) },
    "ledger/remittances/[id]/resolve": { POST: () => ({ body: { lineId: new Types.ObjectId().toString(), resolution: "sorted", writeOff: true } }) },
  },
});
