/**
 * Phase 3 integration: Shipping (3A), Payments (3B) and Returns/Refunds/Risk (3C) together —
 * cash on delivery follows one rule for the order's payment, refunds and the ledger (see services/payments/cod.ts).
 */
import { describe, expect, it } from "vitest";

import { Customer } from "@/models/Customer";
import { LedgerEntry } from "@/models/LedgerEntry";
import { Notification } from "@/models/Notification";
import { Refund } from "@/models/Refund";
import { Shipment } from "@/models/Shipment";
import { getLedgerSummary } from "@/services/ledger/queries";
import { recordRemittance } from "@/services/ledger/remittance";
import { getOrder, transitionOrder } from "@/services/orders";
import { makeProduct } from "@/services/orders/test-fixtures";
import { completeRefund, createRefund } from "@/services/refunds";
import { approveReturn, createClaim, receiveReturn, resolveClaim } from "@/services/returns";
import { advanceMockShipment, requestReattempt } from "@/services/shipping";

import { DAY, confirmedTwoLineOrder, customerReturn, shippedOrder, stockOf, walk } from "./fixtures";

// ---------------------------------------------------------------------------
// Cash on delivery: one rule for order payment, refunds and the ledger
// ---------------------------------------------------------------------------

describe("cash on delivery money", () => {
  it("delivered → paid (courier owes the cash) → remitted → partial refund; net payable adds up", async () => {
    const t = await shippedOrder({ courier: "postex" });
    const total = t.order.total; // 7,500
    const deliveredAt = new Date();
    await advanceMockShipment(t.sellerId, t.shipment.id, { to: "delivered", now: deliveredAt });

    // The customer has paid (refunds are possible right away); the seller hasn't got it yet.
    expect(await getOrder(t.sellerId, t.order.id)).toMatchObject({ status: "delivered", paymentStatus: "paid", amountPaid: total });
    const expected = (await LedgerEntry.find({ orderId: t.order.id, type: "cod_expected" }).lean())!;
    expect(expected).toHaveLength(1);
    expect(expected[0]).toMatchObject({ amount: total, status: "pending" });
    const shipment = (await Shipment.findById(t.shipment.id).lean())!;
    const dueInDays = (new Date(expected[0].dueAt!).getTime() - new Date(shipment.deliveredAt!).getTime()) / DAY;
    expect(dueInDays).toBe(5); // PostEx pays out in 5 days
    const shippingCharge = shipment.shippingCharge;
    let summary = await getLedgerSummary(t.sellerId);
    expect(summary).toMatchObject({ codExpected: total, codOutstanding: total, codReceived: 0, netPayable: -shippingCharge });
    expect(await Notification.countDocuments({ sellerId: t.sellerId, type: "payment_received" })).toBe(0);

    // Courier statement CSV.
    const today = new Date().toISOString().slice(0, 10);
    const remittance = await recordRemittance(t.sellerId, { courier: "postex", remittedAt: today, csv: `Tracking Number,COD Amount\n${shipment.trackingNumber},"Rs ${total.toLocaleString("en-US")}"\n` }, t.actor);
    expect(remittance.totals).toMatchObject({ matched: 1, received: total });
    expect(await getOrder(t.sellerId, t.order.id)).toMatchObject({ paymentStatus: "paid", amountPaid: total });
    summary = await getLedgerSummary(t.sellerId);
    expect(summary).toMatchObject({ codReceived: total, codOutstanding: 0, netPayable: total - shippingCharge });

    // Customer returns 1 suit; the seller refunds it to JazzCash.
    const req = await customerReturn(t.order.id, { items: [{ orderItemId: t.order.items[0].id, quantity: 1 }], reason: "not_as_described", resolution: "refund", refundAccount: { method: "jazzcash", accountTitle: "Sana Malik", accountNumber: "03001234567" } });
    expect(await Notification.countDocuments({ sellerId: t.sellerId, type: "return_requested", link: `/dashboard/returns/${req.id}` })).toBe(1);
    await approveReturn(t.sellerId, req.id, { resolution: "refund", requiresReturn: true, items: [{ orderItemId: t.order.items[0].id, quantity: 1 }] }, t.actor);
    await receiveReturn(t.sellerId, req.id, { action: "restock" }, t.actor);
    const refund = (await Refund.findOne({ orderId: t.order.id, status: "pending" }).lean())!;
    expect(refund).toMatchObject({ amount: 3000, method: "jazzcash" });
    await completeRefund(t.sellerId, refund._id.toString(), { reference: "JC-123" }, t.actor);
    expect(await getOrder(t.sellerId, t.order.id)).toMatchObject({ paymentStatus: "partially_refunded", amountPaid: total, amountRefunded: 3000 });
    summary = await getLedgerSummary(t.sellerId);
    expect(summary).toMatchObject({ refunds: 3000, netPayable: total - shippingCharge - 3000 });
    expect(await stockOf(t.suit)).toBe(9);
    const customer = (await Customer.findById(t.order.customer.id).lean())!;
    expect(customer.riskReasons?.map((r) => r.code)).toContain("returns");
  });

  it("a refund before the courier pays out: the customer is refunded, the ledger shows the seller out of pocket until remittance", async () => {
    const t = await shippedOrder({ courier: "leopards" });
    await walk(t.sellerId, t.shipment.id, "delivered");
    const refund = await createRefund(t.sellerId, t.order.id, { amount: 1500, method: "easypaisa", reason: "Late delivery goodwill" }, t.actor);
    await completeRefund(t.sellerId, refund.id, { reference: "EP-1" }, t.actor);
    const shippingCharge = (await Shipment.findById(t.shipment.id).lean())!.shippingCharge;
    expect(await getOrder(t.sellerId, t.order.id)).toMatchObject({ paymentStatus: "partially_refunded", amountPaid: t.order.total, amountRefunded: 1500 });
    expect(await getLedgerSummary(t.sellerId)).toMatchObject({ codOutstanding: t.order.total, refunds: 1500, netPayable: -shippingCharge - 1500 });
    // Refund limit = what the customer paid minus what's refunded.
    await expect(createRefund(t.sellerId, t.order.id, { amount: t.order.total, method: "easypaisa", reason: "Goodwill" }, t.actor)).rejects.toMatchObject({ code: "REFUND_TOO_LARGE" });
  });

  it("self delivery (no courier): 'Mark delivered' = the seller collected the cash", async () => {
    const t = await confirmedTwoLineOrder();
    for (const to of ["processing", "shipped", "delivered"] as const) await transitionOrder(t.sellerId, t.order.id, to, t.actor);
    expect(await getOrder(t.sellerId, t.order.id)).toMatchObject({ paymentStatus: "paid", amountPaid: t.order.total });
    expect(await getLedgerSummary(t.sellerId)).toMatchObject({ codReceived: t.order.total, codOutstanding: 0, netPayable: t.order.total });
  });

  it("failed delivery → re-attempt → delivered: paid once, not counted as a refusal", async () => {
    const t = await shippedOrder();
    await walk(t.sellerId, t.shipment.id, "ready_for_return");
    const failed = await Notification.find({ sellerId: t.sellerId, type: "courier_return" }).lean();
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ link: `/dashboard/orders/${t.order.id}` });
    await requestReattempt(t.sellerId, t.shipment.id, t.actor);
    await walk(t.sellerId, t.shipment.id, "out_for_delivery", "delivered");
    const order = await getOrder(t.sellerId, t.order.id);
    expect(order).toMatchObject({ status: "delivered", paymentStatus: "paid", amountPaid: t.order.total });
    expect(await LedgerEntry.countDocuments({ orderId: t.order.id, type: "cod_expected" })).toBe(1);
    const customer = (await Customer.findById(t.order.customer.id).lean())!;
    expect(customer.riskReasons?.map((r) => r.code)).not.toContain("refused");
  });

  it("exchange for a dearer item: the new order collects the difference; cheaper: the difference is refunded", async () => {
    const t = await shippedOrder();
    await walk(t.sellerId, t.shipment.id, "delivered");
    const dearer = await makeProduct(t.sellerId, { name: "Embroidered suit", price: 4200, stockQuantity: 5 });
    const cheaper = await makeProduct(t.sellerId, { name: "Plain dupatta", price: 900, stockQuantity: 5 });

    const up = await customerReturn(t.order.id, { items: [{ orderItemId: t.order.items[0].id, quantity: 1 }], reason: "not_as_described", resolution: "exchange" });
    const upDone = await approveReturn(t.sellerId, up.id, { resolution: "exchange", requiresReturn: true, exchangeItems: [{ productId: dearer._id.toString(), quantity: 1 }] }, t.actor);
    const upOrder = await getOrder(t.sellerId, upDone.replacementOrder!.id);
    expect(upOrder).toMatchObject({ paymentMethod: "cod", total: 1200, discount: 3000 });

    const down = await customerReturn(t.order.id, { items: [{ orderItemId: t.order.items[1].id, quantity: 1 }], reason: "not_as_described", resolution: "exchange", refundAccount: { method: "jazzcash", accountTitle: "Sana", accountNumber: "03001234567" } });
    const downDone = await approveReturn(t.sellerId, down.id, { resolution: "exchange", requiresReturn: true, exchangeItems: [{ productId: cheaper._id.toString(), quantity: 1 }] }, t.actor);
    expect(downDone.refunds).toEqual([expect.objectContaining({ amount: 600, status: "pending", source: "exchange_difference" })]);
    expect((await getOrder(t.sellerId, downDone.replacementOrder!.id)).total).toBe(0);
  });

  it("lost parcel: courier claim reimbursed → claim credit in the ledger", async () => {
    const t = await shippedOrder({ courier: "leopards" });
    await walk(t.sellerId, t.shipment.id, "lost");
    expect(await Notification.countDocuments({ sellerId: t.sellerId, link: `/dashboard/orders/${t.order.id}`, severity: "error" })).toBe(1);
    const claim = await createClaim(t.sellerId, { orderId: t.order.id, type: "lost_in_transit", description: "Courier lost it" }, t.actor);
    await resolveClaim(t.sellerId, claim.id, { outcome: "reimbursed", amount: 5000 }, t.actor);
    const credit = (await LedgerEntry.findOne({ orderId: t.order.id, type: "claim" }).lean())!;
    expect(credit).toMatchObject({ direction: "credit", amount: 5000, status: "settled" });
    expect((await getLedgerSummary(t.sellerId)).claims).toBe(5000);
  });
});
