/**
 * Phase 3 integration: Shipping (3A), Payments (3B) and Returns/Refunds/Risk (3C) together —
 * cancelling an order cancels its courier booking at once and refunds prepaid money.
 */
import { describe, expect, it } from "vitest";

import { LedgerEntry } from "@/models/LedgerEntry";
import { Notification } from "@/models/Notification";
import { Shipment } from "@/models/Shipment";
import { getLedgerSummary } from "@/services/ledger/queries";
import { getOrder } from "@/services/orders";
import { approvePayment, getOrderPayments, markOrderPaid, submitProof, updatePaymentSettings } from "@/services/payments";
import { completeRefund } from "@/services/refunds";
import { cancelOrderWithRefund } from "@/services/refunds/cancel";
import { pngFile } from "@/services/returns/test-fixtures";
import { bookShipment } from "@/services/shipping";
import { shippingSeller } from "@/services/shipping/test-fixtures";

import { confirmedTwoLineOrder, ip, stockOf, tokenOf } from "./fixtures";

// ---------------------------------------------------------------------------
// Cancelling an order cancels its courier booking at once
// ---------------------------------------------------------------------------

describe("cancel before pickup", () => {
  it("cancels the booking and the shipping charge immediately (COD: no refund)", async () => {
    const t = await confirmedTwoLineOrder();
    const shipment = await bookShipment(t.sellerId, { orderId: t.order.id }, t.actor);
    const { order, refund } = await cancelOrderWithRefund(t.sellerId, t.order.id, t.actor, { reason: "Customer changed mind" });
    expect(order).toMatchObject({ status: "cancelled", courier: null, trackingNumber: null });
    expect(refund).toBeNull();
    expect(await Shipment.findById(shipment.id).lean()).toMatchObject({ status: "cancelled", isActive: false });
    expect((await LedgerEntry.findOne({ orderId: t.order.id, type: "shipping_charge" }).lean())!.status).toBe("cancelled");
    const summary = await getLedgerSummary(t.sellerId);
    expect(summary.shippingCharges).toBe(0);
    expect([await stockOf(t.suit), await stockOf(t.dupatta)]).toEqual([10, 10]);
  });

  it("prepaid bank transfer via the pay page → approve → cancel before pickup → automatic refund", async () => {
    const seller = await shippingSeller();
    await updatePaymentSettings(seller.sellerId, {
      cod: { enabled: true },
      jazzcash: { enabled: false, accountTitle: null, accountNumber: null, useGateway: false },
      easypaisa: { enabled: false, accountTitle: null, accountNumber: null, useGateway: false },
      bankTransfer: { enabled: true, bankName: "Meezan Bank", accountTitle: "Ayesha's Boutique", iban: "PK36SCBL0000001123456702", accountNumber: null },
      card: { enabled: false },
      instructions: null,
    });
    const t = await confirmedTwoLineOrder({ paymentMethod: "bank_transfer", seller });
    await submitProof(await tokenOf(t.order.id), { method: "bank_transfer", amount: String(t.order.total), reference: "IBFT-1" }, pngFile(), { ip: ip() });
    expect(await Notification.countDocuments({ sellerId: t.sellerId, type: "payment_proof", link: "/dashboard/payments?tab=proofs" })).toBe(1);
    const proof = (await getOrderPayments(t.sellerId, t.order.id)).payments[0];
    await approvePayment(t.sellerId, proof.id, {}, t.actor);
    const shipment = await bookShipment(t.sellerId, { orderId: t.order.id }, t.actor);
    expect(shipment.codAmount).toBe(0);

    const { order, refund } = await cancelOrderWithRefund(t.sellerId, t.order.id, t.actor);
    expect(order).toMatchObject({ status: "cancelled", paymentStatus: "paid" });
    expect(refund).toMatchObject({ amount: t.order.total, status: "pending", toOriginalMethod: true, method: "bank_transfer", source: "cancellation" });
    expect(await Notification.countDocuments({ sellerId: t.sellerId, type: "refund_due", link: "/dashboard/returns?tab=refunds" })).toBe(1);
    expect((await LedgerEntry.findOne({ orderId: t.order.id, type: "shipping_charge" }).lean())!.status).toBe("cancelled");

    await completeRefund(t.sellerId, refund!.id, { reference: "IBFT-BACK-1" }, t.actor);
    expect(await getOrder(t.sellerId, t.order.id)).toMatchObject({ paymentStatus: "refunded", amountRefunded: t.order.total });
    const summary = await getLedgerSummary(t.sellerId);
    expect(summary).toMatchObject({ prepaidReceived: t.order.total, refunds: t.order.total, shippingCharges: 0, netPayable: 0 });
  });

  it("wrong-amount transfer → partially paid → cancel refunds only what was paid", async () => {
    const t = await confirmedTwoLineOrder({ paymentMethod: "bank_transfer" });
    await markOrderPaid(t.sellerId, t.order.id, { method: "bank_transfer", amount: 5000, reference: "IBFT-2" }, t.actor);
    expect(await getOrder(t.sellerId, t.order.id)).toMatchObject({ paymentStatus: "partially_paid", amountPaid: 5000 });
    const { refund } = await cancelOrderWithRefund(t.sellerId, t.order.id, t.actor);
    expect(refund).toMatchObject({ amount: 5000 });
    await completeRefund(t.sellerId, refund!.id, { reference: "R-2" }, t.actor);
    expect(await getOrder(t.sellerId, t.order.id)).toMatchObject({ paymentStatus: "refunded", amountPaid: 5000, amountRefunded: 5000 });
  });
});

