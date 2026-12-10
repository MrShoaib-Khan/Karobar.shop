/**
 * Phase 3 integration: Shipping (3A), Payments (3B) and Returns/Refunds/Risk (3C) together —
 * every unit goes back on the shelf exactly once, whichever path brings it back.
 */
import { describe, expect, it } from "vitest";

import { Customer } from "@/models/Customer";
import { Refund } from "@/models/Refund";
import { getOrder, transitionOrder } from "@/services/orders";
import { createRefund } from "@/services/refunds";
import { approveReturn, receiveReturn } from "@/services/returns";
import { acceptReturn } from "@/services/shipping";

import { customerReturn, ledgerOf, shippedOrder, stockOf, walk } from "./fixtures";

// ---------------------------------------------------------------------------
// Stock: every unit goes back on the shelf exactly once
// ---------------------------------------------------------------------------

describe("restock exactly once", () => {
  it("courier return to sender: refused → accept return → returned restocks once, return charge, risk up", async () => {
    const t = await shippedOrder({ courier: "leopards" });
    expect([await stockOf(t.suit), await stockOf(t.dupatta)]).toEqual([8, 9]);

    await walk(t.sellerId, t.shipment.id, "ready_for_return");
    expect((await getOrder(t.sellerId, t.order.id)).status).toBe("return_initiated");
    // Risk follows the courier's refusal without any seller action.
    const risk = (await Customer.findById(t.order.customer.id).lean())!;
    expect(risk.riskReasons?.map((r) => r.code)).toContain("refused");

    await acceptReturn(t.sellerId, t.shipment.id, t.actor);
    await walk(t.sellerId, t.shipment.id, "returning", "returned");
    const order = await getOrder(t.sellerId, t.order.id);
    expect(order).toMatchObject({ status: "returned", paymentStatus: "unpaid", amountPaid: 0 });
    // Courier "returning" / "returned" updates move the order forward only (no bounce through shipped).
    expect(order.statusHistory.map((h) => h.status)).toEqual(["pending", "confirmed", "processing", "shipped", "return_initiated", "returned"]);
    expect([await stockOf(t.suit), await stockOf(t.dupatta)]).toEqual([10, 10]);

    // A late "Parcel received back" can't restock again.
    await expect(transitionOrder(t.sellerId, t.order.id, "returned", t.actor)).rejects.toMatchObject({ status: 409 });
    expect([await stockOf(t.suit), await stockOf(t.dupatta)]).toEqual([10, 10]);

    const entries = await ledgerOf(t.order.id);
    const shipping = entries.find((e) => e.type === "shipping_charge")!;
    const ret = entries.find((e) => e.type === "return_charge")!;
    expect(ret.amount).toBe(Math.round(shipping.amount * 0.5)); // Leopards: 50% of the forward charge
    expect(entries.some((e) => e.type === "cod_expected")).toBe(false);
    // Refused COD: the customer paid nothing, so there is nothing to refund.
    await expect(createRefund(t.sellerId, t.order.id, { amount: 100, method: "jazzcash", reason: "Goodwill" }, t.actor)).rejects.toMatchObject({ code: "NOTHING_TO_REFUND" });
  });

  it("customer returns 1 of 2 suits: restocks 1; a later full return restocks only the rest", async () => {
    const t = await shippedOrder();
    await walk(t.sellerId, t.shipment.id, "delivered");
    const req = await customerReturn(t.order.id, { items: [{ orderItemId: t.order.items[0].id, quantity: 1 }], reason: "not_as_described", resolution: "refund", refundAccount: { method: "jazzcash", accountTitle: "Sana Malik", accountNumber: "03001234567" } });
    await approveReturn(t.sellerId, req.id, { resolution: "refund", requiresReturn: true }, t.actor);
    await receiveReturn(t.sellerId, req.id, { action: "restock" }, t.actor);
    expect([await stockOf(t.suit), await stockOf(t.dupatta)]).toEqual([9, 9]);

    // The seller then takes everything else back by hand from the order screen.
    await transitionOrder(t.sellerId, t.order.id, "return_initiated", t.actor);
    await transitionOrder(t.sellerId, t.order.id, "returned", t.actor);
    expect([await stockOf(t.suit), await stockOf(t.dupatta)]).toEqual([10, 10]);
  });

  it("full customer return: 'Parcel received back' first, then 'Item received' — still once", async () => {
    const t = await shippedOrder();
    await walk(t.sellerId, t.shipment.id, "delivered");
    const req = await customerReturn(t.order.id, {
      items: t.order.items.map((i) => ({ orderItemId: i.id, quantity: i.quantity })),
      reason: "not_as_described",
      resolution: "refund",
      refundAccount: { method: "easypaisa", accountTitle: "Sana Malik", accountNumber: "03001234567" },
    });
    await approveReturn(t.sellerId, req.id, { resolution: "refund", requiresReturn: true }, t.actor);
    expect((await getOrder(t.sellerId, t.order.id)).status).toBe("return_initiated");
    await transitionOrder(t.sellerId, t.order.id, "returned", t.actor);
    expect([await stockOf(t.suit), await stockOf(t.dupatta)]).toEqual([10, 10]);
    await receiveReturn(t.sellerId, req.id, { action: "restock" }, t.actor);
    expect([await stockOf(t.suit), await stockOf(t.dupatta)]).toEqual([10, 10]);
    // The refund was still recorded when the item arrived.
    expect(await Refund.countDocuments({ orderId: t.order.id, status: "pending" })).toBe(1);
  });

  it("write-off: a damaged return never goes back on the shelf, and closing the order doesn't restock it", async () => {
    const t = await shippedOrder();
    await walk(t.sellerId, t.shipment.id, "delivered");
    const req = await customerReturn(t.order.id, { items: [{ orderItemId: t.order.items[1].id, quantity: 1 }], reason: "damaged", resolution: "refund", refundAccount: { method: "jazzcash", accountTitle: "Sana", accountNumber: "03001234567" } });
    await approveReturn(t.sellerId, req.id, { resolution: "refund", requiresReturn: true }, t.actor);
    await receiveReturn(t.sellerId, req.id, { action: "write_off" }, t.actor);
    expect(await stockOf(t.dupatta)).toBe(9);
    await transitionOrder(t.sellerId, t.order.id, "return_initiated", t.actor);
    await transitionOrder(t.sellerId, t.order.id, "returned", t.actor);
    expect([await stockOf(t.suit), await stockOf(t.dupatta)]).toEqual([10, 9]);
  });
});

