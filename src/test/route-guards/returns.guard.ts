import { expect } from "vitest";

import { Claim } from "@/models/Claim";
import { Customer } from "@/models/Customer";
import { Order } from "@/models/Order";
import { Refund } from "@/models/Refund";
import { ReturnRequest } from "@/models/ReturnRequest";
import { createRefund } from "@/services/refunds";
import { createClaim, signTrackSession, submitReturnRequest } from "@/services/returns";
import { placeOrder } from "@/services/returns/test-fixtures";
import { sellerActor } from "@/services/orders/test-fixtures";

import { defineGuards } from "./registry";

export default defineGuards({
  prefixes: ["returns", "refunds", "risk"],
  async setup(sellerId) {
    const actor = sellerActor(sellerId);
    const { order } = await placeOrder(sellerId, { paymentMethod: "jazzcash" });
    const token = (await Order.findById(order.id).lean())!.publicToken;
    const request = await submitReturnRequest(
      token,
      { items: [{ orderItemId: order.items[0].id, quantity: 1 }], reason: "missing_item", resolution: "refund" },
      [],
      { sessionCookie: signTrackSession(order.id), ip: "10.99.0.1" }
    );
    const refund = await createRefund(sellerId, order.id, { amount: 100, method: "original", reason: "Goodwill" }, actor);
    const claim = await createClaim(sellerId, { orderId: order.id, type: "delivered_not_received" }, actor);
    const unchanged = async () => {
      expect((await ReturnRequest.findById(request.id).lean())!.status).toBe("requested");
      expect((await Refund.findById(refund.id).lean())!.status).toBe("pending");
      expect((await Claim.findById(claim.id).lean())!.status).toBe("open");
      const o = (await Order.findById(order.id).lean())!;
      expect(o.items.map((i) => i.quantity)).toEqual([2, 1]);
      expect((await Customer.findById(order.customer.id).lean())!.fakeOrderIds).toHaveLength(0);
    };
    return {
      returns: { params: { id: request.id, orderId: order.id, claimId: claim.id }, verifyUnchanged: unchanged },
      refunds: { params: { id: refund.id } },
      risk: { params: { id: order.customer.id } },
    };
  },
  bodies: {
    "returns/[id]": { GET: () => ({}) },
    "returns/[id]/approve": { POST: () => ({ body: { resolution: "refund", requiresReturn: false } }) },
    "returns/[id]/reject": { POST: () => ({ body: { reason: "Not accepted by intruder" } }) },
    "returns/[id]/request-info": { POST: () => ({ body: { question: "Send more photos please" } }) },
    "returns/[id]/receive": { POST: () => ({ body: { action: "restock" } }) },
    "returns/[id]/escalate": { POST: () => ({ body: { reason: "Intruder escalation" } }) },
    "returns/order/[orderId]": { GET: () => ({}) },
    "returns/order/[orderId]/partial-cancel": { POST: () => ({ body: { items: [{ orderItemId: "64b000000000000000000001", quantity: 1 }] } }) },
    "returns/order/[orderId]/cancel": { POST: () => ({ body: {} }) },
    "returns/order/[orderId]/fake": { POST: () => ({ body: { fake: true } }) },
    "returns/claims/[claimId]": { GET: () => ({}) },
    "returns/claims/[claimId]/file": { POST: () => ({ body: { courierReference: "HACK-1" } }) },
    "returns/claims/[claimId]/resolve": { POST: () => ({ body: { outcome: "rejected", reason: "Intruder" } }) },
    "refunds/[id]": { GET: () => ({}) },
    "refunds/[id]/complete": { POST: () => ({ body: { reference: "HACK-REF" } }) },
    "refunds/[id]/fail": { POST: () => ({ body: { reason: "Intruder" } }) },
    "risk/customers/[id]": { GET: () => ({}) },
    "risk/customers/[id]/recompute": { POST: () => ({}) },
  },
});
