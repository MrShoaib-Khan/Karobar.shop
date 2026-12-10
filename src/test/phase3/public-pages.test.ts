/**
 * Phase 3 integration: the public tracking and pay pages show the real courier updates and the
 * money due — and nothing internal (courier cost, markup, fees, full phone/address, other orders).
 */
import { describe, expect, it } from "vitest";

import { Order } from "@/models/Order";
import { getPayPage } from "@/services/payments";
import { getTrackView } from "@/services/returns";
import { bookShipment } from "@/services/shipping";

import { confirmedTwoLineOrder, ip, shippedOrder, tokenOf, walk } from "./fixtures";

const INTERNAL = /courierCost|markup|breakdown|shippingCharge|returnCharge|sellerId|customerId|"_id"|fuel|House 5|providerRef/i;

describe("public tracking page", () => {
  it("shows the courier's updates in plain words, the courier and its site", async () => {
    const t = await shippedOrder({ courier: "leopards" });
    await walk(t.sellerId, t.shipment.id, "delivered");
    const other = await confirmedTwoLineOrder({ seller: t });
    const view = await getTrackView(await tokenOf(t.order.id), { ip: ip() });
    expect(view.courier).toMatchObject({ name: "Leopards Courier", trackingNumber: t.shipment.trackingNumber, website: "https://www.leopardscourier.com", testMode: true });
    expect(view.courier!.events.map((e) => e.text)).toEqual(["Delivered", "Out for delivery — the rider will call you", "On the way to your city", "Picked up by the courier", "Courier booked"]);
    expect(view.payment).toBeNull();
    const json = JSON.stringify(view);
    expect(json).not.toMatch(INTERNAL);
    expect(json).not.toContain(other.order.orderNumber);
  });

  it("links a prepaid order with money due to its pay page, and the pay page links back", async () => {
    const t = await confirmedTwoLineOrder({ paymentMethod: "bank_transfer" });
    const token = await tokenOf(t.order.id);
    const view = await getTrackView(token, { ip: ip() });
    expect(view.payment).toEqual({ due: t.order.total, payUrl: `/pay/${token}` });
    const pay = await getPayPage(token);
    expect(pay.trackUrl).toBe(`/track/${token}`);
    expect(JSON.stringify(pay)).not.toMatch(INTERNAL);

    // Paid in full → no pay link. COD → the rider collects, no pay link either.
    await Order.updateOne({ _id: t.order.id }, { $set: { amountPaid: t.order.total, paymentStatus: "paid" } });
    expect((await getTrackView(token, { ip: ip() })).payment).toBeNull();
    const cod = await confirmedTwoLineOrder();
    await bookShipment(cod.sellerId, { orderId: cod.order.id }, cod.actor);
    const codView = await getTrackView(await tokenOf(cod.order.id), { ip: ip() });
    expect(codView.payment).toBeNull();
    expect(codView.courier!.events.map((e) => e.text)).toEqual(["Courier booked"]);
  });
});
