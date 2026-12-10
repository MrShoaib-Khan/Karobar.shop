/**
 * Phase 3 integration: a booked parcel carries the cash to collect, the weight and the address —
 * order changes that would make it wrong wait until the booking is cancelled, and the booking
 * uses the order as it is after a partial cancellation.
 */
import { describe, expect, it } from "vitest";

import { Notification } from "@/models/Notification";
import { updateOrder } from "@/services/orders";
import { partialCancelOrder } from "@/services/orders/partial-cancel";
import { markOrderPaid } from "@/services/payments";
import { bookShipment, cancelShipment, getBookingContext } from "@/services/shipping";

import { confirmedTwoLineOrder } from "./fixtures";

describe("booked parcel and order changes", () => {
  it("books what is left after a partial cancellation (weight, cash to collect, contents)", async () => {
    const t = await confirmedTwoLineOrder(); // 2 × suit 600 g + 1 × dupatta 300 g, Rs 7,500
    const { order } = await partialCancelOrder(t.sellerId, t.order.id, { items: [{ orderItemId: t.order.items[0].id, quantity: 1 }] }, t.actor);
    expect(order.total).toBe(4500);
    const ctx = await getBookingContext(t.sellerId, t.order.id);
    expect(ctx.defaults).toMatchObject({ weightGrams: 900, codAmount: 4500, contents: "1× Lawn suit, 1× Dupatta" });
  });

  it("edits and partial cancellations wait until the booking is cancelled", async () => {
    const t = await confirmedTwoLineOrder();
    const shipment = await bookShipment(t.sellerId, { orderId: t.order.id }, t.actor);
    await expect(partialCancelOrder(t.sellerId, t.order.id, { items: [{ orderItemId: t.order.items[0].id, quantity: 1 }] }, t.actor)).rejects.toMatchObject({ status: 409, code: "COURIER_BOOKED" });
    await expect(updateOrder(t.sellerId, t.order.id, { discount: 500 }, t.actor)).rejects.toMatchObject({ status: 409, code: "COURIER_BOOKED" });
    await expect(updateOrder(t.sellerId, t.order.id, { customerNote: "Call before coming" }, t.actor)).resolves.toMatchObject({ customerNote: "Call before coming" });

    await cancelShipment(t.sellerId, shipment.id, t.actor);
    await expect(updateOrder(t.sellerId, t.order.id, { discount: 500 }, t.actor)).resolves.toMatchObject({ total: 7000 });
    const again = await bookShipment(t.sellerId, { orderId: t.order.id }, t.actor);
    expect(again.codAmount).toBe(7000);
  });
});

describe("paid after the courier was booked", () => {
  it("warns the seller that the rider would collect again", async () => {
    const t = await confirmedTwoLineOrder();
    const shipment = await bookShipment(t.sellerId, { orderId: t.order.id }, t.actor);
    expect(shipment.codAmount).toBe(7500);
    await markOrderPaid(t.sellerId, t.order.id, { method: "jazzcash", amount: 7500, reference: "JC-9" }, t.actor);
    const warning = await Notification.findOne({ sellerId: t.sellerId, title: /will still collect Rs 7,500/ }).lean();
    expect(warning).toMatchObject({ link: `/dashboard/orders/${t.order.id}`, body: expect.stringContaining("Rs 0 before pickup") });
  });
});
