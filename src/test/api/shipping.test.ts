import { afterEach, describe, expect, it, vi } from "vitest";

import { POST as cronSync } from "@/app/(backend)/api/cron/shipping/sync/route";
import { GET as listRoute } from "@/app/(backend)/api/shipping/route";
import { POST as bookRoute } from "@/app/(backend)/api/shipping/book/route";
import { POST as bulkRoute } from "@/app/(backend)/api/shipping/book/bulk/route";
import { GET as citiesRoute } from "@/app/(backend)/api/shipping/cities/route";
import { GET as orderShipping } from "@/app/(backend)/api/shipping/orders/[orderId]/route";
import { POST as pickupRoute } from "@/app/(backend)/api/shipping/pickup/route";
import { POST as quoteRoute } from "@/app/(backend)/api/shipping/quote/route";
import { GET as getSettings, PUT as putSettings } from "@/app/(backend)/api/shipping/settings/route";
import { GET as getShipmentRoute, PATCH as patchShipment } from "@/app/(backend)/api/shipments/[id]/route";
import { POST as acceptRoute } from "@/app/(backend)/api/shipments/[id]/accept-return/route";
import { POST as advanceRoute } from "@/app/(backend)/api/shipments/[id]/advance/route";
import { POST as cancelRoute } from "@/app/(backend)/api/shipments/[id]/cancel/route";
import { GET as labelRoute } from "@/app/(backend)/api/shipments/[id]/label/route";
import { POST as reattemptRoute } from "@/app/(backend)/api/shipments/[id]/reattempt/route";
import { POST as webhook } from "@/app/(backend)/api/webhooks/couriers/[courier]/route";
import { Notification } from "@/models/Notification";
import { Order } from "@/models/Order";
import { Shipment } from "@/models/Shipment";
import { confirmedOrder, shippingSeller } from "@/services/shipping/test-fixtures";
import { callRoute, makeRequest } from "@/test/helpers";

afterEach(() => vi.unstubAllEnvs());

const LEAK = /courierCost|markup|"fees"|"base"|breakdown|"gst"/;

async function seller(markupPercent = 15) {
  return shippingSeller({ markupPercent });
}

async function bookVia(cookie: string, orderId: string, courier?: string) {
  const res = await callRoute(bookRoute, makeRequest("/api/shipping/book", { cookie, body: { orderId, ...(courier ? { courier } : {}) } }));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data as { id: string; trackingNumber: string; shippingCharge: number };
}

describe("seller APIs", () => {
  it("city search with aliases", async () => {
    const { cookie } = await seller();
    const res = await callRoute(citiesRoute, makeRequest("/api/shipping/cities", { cookie, searchParams: { search: "pindi" } }));
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({ name: "Rawalpindi", province: "Punjab", isRemote: false });
  });

  it("quote: final prices only, cheapest flagged", async () => {
    const { cookie } = await seller();
    const res = await callRoute(quoteRoute, makeRequest("/api/shipping/quote", { cookie, body: { destinationCity: "Khi", weightGrams: 800, codAmount: 3000 } }));
    expect(res.status).toBe(200);
    expect(res.body.data.destination.name).toBe("Karachi");
    expect(res.body.data.quotes[0]).toMatchObject({ courier: "postex", isCheapest: true, total: Math.round(336 * 1.15) });
    expect(JSON.stringify(res.body)).not.toMatch(LEAK);
    const bad = await callRoute(quoteRoute, makeRequest("/api/shipping/quote", { cookie, body: { destinationCity: "", weightGrams: 0, codAmount: -1 } }));
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.errors)).toEqual(expect.arrayContaining(["destinationCity", "weightGrams", "codAmount"]));
  });

  it("book → list → pickup → cancel, nothing internal leaks", async () => {
    const { cookie, sellerId } = await seller();
    const { order } = await confirmedOrder(sellerId);
    const ctx = await callRoute(orderShipping, makeRequest(`/api/shipping/orders/${order.id}`, { cookie }), { orderId: order.id });
    expect(ctx.status).toBe(200);
    expect(ctx.body.data).toMatchObject({ current: null, booking: { canBook: true, recommended: "postex" } });
    const s = await bookVia(cookie, order.id);
    for (const [route, params, url] of [
      [getShipmentRoute, { id: s.id }, `/api/shipments/${s.id}`],
      [orderShipping, { orderId: order.id }, `/api/shipping/orders/${order.id}`],
      [listRoute, {}, "/api/shipping?tab=booked"],
      [labelRoute, { id: s.id }, `/api/shipments/${s.id}/label`],
    ] as const) {
      const res = await callRoute(route as typeof listRoute, makeRequest(url, { cookie }), params);
      expect(res.status, url).toBe(200);
      expect(JSON.stringify(res.body), url).not.toMatch(LEAK);
    }
    const list = await callRoute(listRoute, makeRequest("/api/shipping", { cookie, searchParams: { tab: "booked" } }));
    expect(list.body.data).toMatchObject({ counts: { booked: 1 }, total: 1 });
    const pickup = await callRoute(pickupRoute, makeRequest("/api/shipping/pickup", { cookie, body: { shipmentIds: [s.id] } }));
    expect(pickup.body.data.requested).toBe(1);
    const cancel = await callRoute(cancelRoute, makeRequest(`/api/shipments/${s.id}/cancel`, { cookie, body: {} }), { id: s.id });
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.status).toBe("cancelled");
  });

  it("cancel after pickup → 409 with the RTO warning; edit locked", async () => {
    const { cookie, sellerId } = await seller();
    const { order } = await confirmedOrder(sellerId);
    const s = await bookVia(cookie, order.id, "tcs");
    const adv = await callRoute(advanceRoute, makeRequest(`/api/shipments/${s.id}/advance`, { cookie, body: { to: "picked_up" } }), { id: s.id });
    expect(adv.status).toBe(200);
    const cancel = await callRoute(cancelRoute, makeRequest(`/api/shipments/${s.id}/cancel`, { cookie, body: {} }), { id: s.id });
    expect(cancel.status).toBe(409);
    expect(cancel.body).toMatchObject({ code: "RTO_WARNING", message: "This order is with the courier. Cancelling now sends the parcel back to you, and the courier charges for the return." });
    const edit = await callRoute(patchShipment, makeRequest(`/api/shipments/${s.id}`, { method: "PATCH", cookie, body: { codAmount: 10 } }), { id: s.id });
    expect(edit.body.code).toBe("SHIPMENT_LOCKED");
  });

  it("failed delivery actions through the API", async () => {
    const { cookie, sellerId } = await seller();
    const { order } = await confirmedOrder(sellerId);
    const s = await bookVia(cookie, order.id, "leopards");
    for (const to of ["picked_up", "ready_for_return"]) await callRoute(advanceRoute, makeRequest("/x", { cookie, body: { to } }), { id: s.id });
    const re = await callRoute(reattemptRoute, makeRequest("/x", { cookie, body: {} }), { id: s.id });
    expect(re.status).toBe(200);
    expect(re.body.message).toBe("Re-attempt requested from the courier");
    const acc = await callRoute(acceptRoute, makeRequest("/x", { cookie, body: {} }), { id: s.id });
    expect(acc.status).toBe(200);
    expect(acc.body.data.returnAcceptedAt).toBeTruthy();
  });

  it("advance is unavailable in production", async () => {
    const { cookie, sellerId } = await seller();
    const { order } = await confirmedOrder(sellerId);
    const s = await bookVia(cookie, order.id);
    vi.stubEnv("NODE_ENV", "production");
    const res = await callRoute(advanceRoute, makeRequest("/x", { cookie, body: {} }), { id: s.id });
    expect(res.status).toBe(404);
  });

  it("settings: defaults to the business address, validates the custom one", async () => {
    const { cookie } = await seller();
    const get = await callRoute(getSettings, makeRequest("/api/shipping/settings", { cookie }));
    expect(get.body.data).toMatchObject({ useBusinessAddress: true, pickupAddress: { city: "Lahore", line1: "Shop 12, Liberty Market" }, defaultCourierRule: "cheapest_cod" });
    const bad = await callRoute(putSettings, makeRequest("/api/shipping/settings", { method: "PUT", cookie, body: { useBusinessAddress: false, defaultCourierRule: "preferred" } }));
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.errors)).toEqual(expect.arrayContaining(["pickupAddress.line1", "preferredCourier"]));
    const put = await callRoute(
      putSettings,
      makeRequest("/api/shipping/settings", { method: "PUT", cookie, body: { useBusinessAddress: false, pickupAddress: { line1: "Warehouse 3, Kot Lakhpat", city: "Faisalabad", phone: "0300 1234567" }, defaultCourierRule: "cheapest", fragileDefault: true, defaultWeightGrams: 600 } })
    );
    expect(put.status).toBe(200);
    expect(put.body.data).toMatchObject({ pickupAddress: { city: "Faisalabad", phone: "+923001234567" }, fragileDefault: true });
  });

  it("bulk book", async () => {
    const { cookie, sellerId } = await seller();
    const { order: a } = await confirmedOrder(sellerId);
    const { order: b } = await confirmedOrder(sellerId);
    const res = await callRoute(bulkRoute, makeRequest("/api/shipping/book/bulk", { cookie, body: { orderIds: [a.id, b.id] } }));
    expect(res.body.data).toMatchObject({ booked: 2, failed: 0 });
    expect(JSON.stringify(res.body)).not.toMatch(LEAK);
  });
});

describe("courier webhook", () => {
  async function setup(courier = "leopards") {
    const { cookie, sellerId } = await seller(0);
    const { order } = await confirmedOrder(sellerId);
    const s = await bookVia(cookie, order.id, courier);
    return { sellerId, order, s };
  }
  const hook = (courier: string, body: unknown, headers: Record<string, string> = {}, search?: Record<string, string>) =>
    callRoute(webhook, makeRequest(`/api/webhooks/couriers/${courier}`, { body, headers, searchParams: search }), { courier });

  it("needs the courier's secret", async () => {
    const { s } = await setup();
    const body = { cn_number: s.trackingNumber, status: "Shipment Picked" };
    expect((await hook("leopards", body)).status).toBe(503);
    vi.stubEnv("COURIER_WEBHOOK_SECRET_LEOPARDS", "leo-secret");
    expect((await hook("leopards", body)).status).toBe(401);
    expect((await hook("leopards", body, { "x-webhook-secret": "wrong" })).status).toBe(401);
    expect((await hook("nope", body, { "x-webhook-secret": "leo-secret" })).status).toBe(404);
    expect((await hook("leopards", body, { "x-webhook-secret": "leo-secret" })).status).toBe(200);
    expect((await hook("leopards", body, {}, { secret: "leo-secret" })).status).toBe(200);
    expect((await hook("leopards", body, { authorization: "Bearer leo-secret" })).status).toBe(200);
  });

  it("maps each courier status to the order and is idempotent", async () => {
    vi.stubEnv("COURIER_WEBHOOK_SECRET", "s3cret");
    const { s, order } = await setup();
    const h = { "x-webhook-secret": "s3cret" };
    const start = Date.now();
    const at = (m: number) => new Date(start + m * 60_000).toISOString();
    const send = (status: string, m: number) => hook("leopards", { cn_number: s.trackingNumber, status, activity_date: at(m) }, h);

    expect((await send("Shipment Picked", 1)).body.data).toMatchObject({ applied: 1 });
    expect((await Order.findById(order.id).lean())!.status).toBe("shipped");
    expect((await send("Shipment Picked", 1)).body.data).toMatchObject({ applied: 0 });
    await send("Arrived at Station", 2);
    await send("Ready for Return", 3);
    expect((await Order.findById(order.id).lean())!.status).toBe("return_initiated");
    expect(await Notification.countDocuments({ type: "courier_return", "data.orderId": order.id })).toBe(1);
    await send("Ready for Return", 3);
    expect(await Notification.countDocuments({ type: "courier_return", "data.orderId": order.id })).toBe(1);
    await send("Returned to Shipper", 4);
    expect((await Order.findById(order.id).lean())!.status).toBe("returned");
    expect((await Shipment.findById(s.id).lean())!.trackingEvents.map((e) => e.status)).toEqual(["booked", "picked_up", "in_transit", "ready_for_return", "returned"]);
  });

  it("delivered via the generic body; unknown tracking numbers are ignored", async () => {
    vi.stubEnv("COURIER_WEBHOOK_SECRET", "s3cret");
    const { s, order } = await setup("tcs");
    const res = await hook("tcs", { events: [{ trackingNumber: s.trackingNumber, status: "picked_up", at: new Date(Date.now() + 1000) }, { trackingNumber: s.trackingNumber, status: "delivered", at: new Date(Date.now() + 2000) }, { trackingNumber: "ZZZ", status: "delivered" }] }, { "x-webhook-secret": "s3cret" });
    expect(res.body.data).toEqual({ received: 3, applied: 2, unknown: 1 });
    expect((await Order.findById(order.id).lean())!.status).toBe("delivered");
    expect((await hook("tcs", "not json{", { "x-webhook-secret": "s3cret" })).status).toBe(400);
  });
});

describe("cron sync route", () => {
  it("needs CRON_SECRET as a Bearer token", async () => {
    const req = (auth?: string) => makeRequest("/api/cron/shipping/sync", { method: "POST", headers: auth ? { authorization: auth } : {} });
    vi.stubEnv("CRON_SECRET", "");
    expect((await callRoute(cronSync, req("Bearer x"))).status).toBe(503);
    vi.stubEnv("CRON_SECRET", "cron-1");
    expect((await callRoute(cronSync, req())).status).toBe(401);
    expect((await callRoute(cronSync, req("Bearer nope"))).status).toBe(401);
    const ok = await callRoute(cronSync, req("Bearer cron-1"));
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ checked: expect.any(Number), updated: expect.any(Number), failed: 0 });
  });
});
