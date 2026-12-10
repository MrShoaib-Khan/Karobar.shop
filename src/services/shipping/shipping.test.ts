import { afterEach, describe, expect, it, vi } from "vitest";

import type { ShipmentStatus } from "@/constants/couriers";
import type { LedgerEntryType } from "@/constants/ledger";
import { HttpError } from "@/lib/api";
import { CourierRateCard } from "@/models/CourierRateCard";
import { LedgerEntry } from "@/models/LedgerEntry";
import { Notification } from "@/models/Notification";
import { Order } from "@/models/Order";
import { Product } from "@/models/Product";
import { Shipment } from "@/models/Shipment";
import { getOrder, transitionOrder, cancelOrder } from "@/services/orders";

import {
  RTO_WARNING_MESSAGE,
  SHIPMENT_LOCKED_MESSAGE,
  acceptReturn,
  advanceMockShipment,
  applyTrackingEvents,
  bookShipment,
  bulkBookShipments,
  cancelShipment,
  editShipment,
  getBookingContext,
  getLabelData,
  getShippingSettings,
  handleCourierEvents,
  listShipping,
  loadRateCards,
  orderWeightGrams,
  requestPickup,
  requestReattempt,
  syncShipments,
  updateShippingSettings,
} from "./index";
import { createClaim, resolveClaim } from "@/services/returns/claims";

import { confirmedOrder, shippingSeller } from "./test-fixtures";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.unstubAllEnvs();
});

async function expectHttp(p: Promise<unknown>, status: number, code?: string) {
  const e = await p.then(
    () => null,
    (x: unknown) => x
  );
  expect(e).toBeInstanceOf(HttpError);
  expect((e as HttpError).status).toBe(status);
  if (code) expect((e as HttpError).code).toBe(code);
  return e as HttpError;
}

const ledger = (shipmentId: string, type?: LedgerEntryType) => LedgerEntry.find({ shipmentId, ...(type ? { type } : {}) }).lean();

async function booked(opts: Parameters<typeof confirmedOrder>[1] & { courier?: "tcs" | "leopards" | "mnp" | "postex" | "trax"; markupPercent?: number } = {}) {
  const seller = await shippingSeller({ markupPercent: opts.markupPercent });
  const { order, product } = await confirmedOrder(seller.sellerId, opts);
  const shipment = await bookShipment(seller.sellerId, { orderId: order.id, ...(opts.courier ? { courier: opts.courier } : {}) }, seller.actor);
  return { ...seller, order, product, shipment };
}

async function walk(sellerId: Parameters<typeof advanceMockShipment>[0], id: string, ...steps: ShipmentStatus[]) {
  let s;
  for (const to of steps) s = await advanceMockShipment(sellerId, id, { to });
  return s!;
}

describe("booking", () => {
  it("defaults: weight from products × qty, COD = order total, cheapest COD courier", async () => {
    const { sellerId } = await shippingSeller();
    const { order } = await confirmedOrder(sellerId, { weightGrams: 400, quantity: 2 });
    const ctx = await getBookingContext(sellerId, order.id);
    expect(ctx).toMatchObject({ canBook: true, reason: null, recommended: "postex", defaults: { weightGrams: 800, codAmount: 6000, pieces: 1, fragile: false, destinationCity: "Karachi" } });
    expect(ctx.quotes.quotes[0]).toMatchObject({ courier: "postex", isCheapestCod: true });
    expect(JSON.stringify(ctx)).not.toMatch(/courierCost|markup|breakdown/);
    // `quantity` is already net of a partial cancellation (cancelledQuantity is history only).
    expect(orderWeightGrams({ items: [{ weightGrams: 0, quantity: 2, cancelledQuantity: 1 }] } as never, 250)).toBe(500);
  });

  it("books: Shipment + order fields + processing + shipping charge in the ledger", async () => {
    const { sellerId, order, shipment } = await booked({ markupPercent: 10 });
    expect(shipment).toMatchObject({ courier: "postex", status: "booked", testMode: true, codAmount: 3000, declaredWeightGrams: 700, canCancel: true, orderNumber: order.orderNumber });
    expect(shipment.trackingNumber).toMatch(/^TEST-POSTEX-/);
    expect(JSON.stringify(shipment)).not.toMatch(/courierCost|markup|"fees"|"base"/);
    const fresh = await getOrder(sellerId, order.id);
    expect(fresh).toMatchObject({ status: "processing", courier: "postex", trackingNumber: shipment.trackingNumber });
    const doc = (await Shipment.findById(shipment.id).lean())!;
    expect(doc.fees.markup).toBeGreaterThan(0);
    expect(doc.shippingCharge).toBe(doc.courierCost + doc.fees.markup);
    expect(shipment.shippingCharge).toBe(doc.shippingCharge);
    const entries = await ledger(shipment.id);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ type: "shipping_charge", direction: "debit", amount: doc.shippingCharge, status: "settled", courier: "postex" });
  });

  it("on the live site only connected couriers can be booked; the rest are coming soon", async () => {
    const { sellerId, actor } = await shippingSeller();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENABLE_MOCK_COURIER_ACTIONS", "");
    vi.stubEnv("POSTEX_API_TOKEN", "");
    vi.stubEnv("LEOPARDS_API_KEY", "");

    // Nothing connected: every courier is coming soon and nothing can be booked.
    const { order } = await confirmedOrder(sellerId, { status: "processing" });
    const ctx = await getBookingContext(sellerId, order.id);
    expect(ctx.canBook).toBe(false);
    expect(ctx.reason).toBe("No courier is connected yet — deliver it yourself");
    expect(ctx.quotes.quotes.every((q) => q.comingSoon && !q.available)).toBe(true);
    expect((await getShippingSettings(sellerId)).bookableCouriers).toEqual([]);
    const err = await expectHttp(bookShipment(sellerId, { orderId: order.id, courier: "tcs" }, actor), 422, "COURIER_UNAVAILABLE");
    expect(err.message).toBe("TCS is coming soon");
    expect(await Shipment.countDocuments({ orderId: order.id })).toBe(0);

    // PostEx connected: only PostEx is bookable, and it is the one picked.
    vi.stubEnv("POSTEX_API_TOKEN", "test-token");
    const live = await getBookingContext(sellerId, order.id);
    expect(live.recommended).toBe("postex");
    expect(live.quotes.quotes.filter((q) => q.available).map((q) => q.courier)).toEqual(["postex"]);
    expect((await getShippingSettings(sellerId)).bookableCouriers).toEqual(["postex"]);
    await expectHttp(bookShipment(sellerId, { orderId: order.id, courier: "leopards" }, actor), 422, "COURIER_UNAVAILABLE");

    // A demo/staging server can still use the test courier for everything.
    vi.stubEnv("POSTEX_API_TOKEN", "");
    vi.stubEnv("ENABLE_MOCK_COURIER_ACTIONS", "1");
    expect((await getBookingContext(sellerId, order.id)).quotes.quotes.every((q) => q.available && !q.comingSoon)).toBe(true);
  });

  it("refuses pending orders, double booking and unserved cities", async () => {
    const { sellerId, actor } = await shippingSeller();
    const { order: pending } = await confirmedOrder(sellerId, { status: "pending" });
    await expectHttp(bookShipment(sellerId, { orderId: pending.id }, actor), 409, "NOT_BOOKABLE");
    const { order } = await confirmedOrder(sellerId, { status: "processing" });
    await bookShipment(sellerId, { orderId: order.id, courier: "tcs" }, actor);
    await expectHttp(bookShipment(sellerId, { orderId: order.id }, actor), 409, "ALREADY_BOOKED");
    const { order: remote } = await confirmedOrder(sellerId, { city: "Gilgit" });
    const err = await expectHttp(bookShipment(sellerId, { orderId: remote.id, courier: "postex" }, actor), 422, "COURIER_UNAVAILABLE");
    expect(err.message).toBe("PostEx doesn't deliver to Gilgit");
    const { order: nowhere } = await confirmedOrder(sellerId, { city: "Atlantis" });
    await expectHttp(bookShipment(sellerId, { orderId: nowhere.id }, actor), 422, "COURIER_UNAVAILABLE");
    expect((await getBookingContext(sellerId, nowhere.id)).canBook).toBe(false);
  });

  it("prepaid orders collect nothing; preferred courier rule", async () => {
    const { sellerId, actor } = await shippingSeller();
    await updateShippingSettings(sellerId, { useBusinessAddress: true, defaultCourierRule: "preferred", preferredCourier: "leopards", fragileDefault: true, defaultWeightGrams: 500 });
    const { order } = await confirmedOrder(sellerId, { overrides: { paymentMethod: "bank_transfer" } });
    const s = await bookShipment(sellerId, { orderId: order.id }, actor);
    expect(s).toMatchObject({ courier: "leopards", codAmount: 0, fragile: true, codRemittance: { status: "not_applicable" } });
  });

  it("bulk books cheapest and reports failures per order", async () => {
    const { sellerId, actor } = await shippingSeller();
    const { order: a } = await confirmedOrder(sellerId);
    const { order: b } = await confirmedOrder(sellerId, { status: "pending" });
    const res = await bulkBookShipments(sellerId, [a.id, b.id], actor);
    expect(res).toMatchObject({ booked: 1, failed: 1 });
    expect(res.results[1]).toMatchObject({ ok: false, orderNumber: b.orderNumber, error: "Confirm the order before booking a courier" });
  });

  it("rolls back the courier booking when saving fails", async () => {
    const { sellerId, actor } = await shippingSeller();
    const { order } = await confirmedOrder(sellerId);
    await Order.updateOne({ _id: order.id }, { $set: { status: "cancelled" } });
    await expectHttp(bookShipment(sellerId, { orderId: order.id }, actor), 409);
    expect(await Shipment.countDocuments({ orderId: order.id })).toBe(0);
  });
});

describe("cancel and edit", () => {
  it("cancels before pickup (free): shipment, ledger and order fields", async () => {
    const { sellerId, actor, order, shipment } = await booked();
    const cancelled = await cancelShipment(sellerId, shipment.id, actor, { reason: "Customer changed mind" });
    expect(cancelled).toMatchObject({ status: "cancelled", canCancel: false });
    expect((await ledger(shipment.id, "shipping_charge"))[0].status).toBe("cancelled");
    const o = await getOrder(sellerId, order.id);
    expect(o).toMatchObject({ status: "processing", courier: null, trackingNumber: null });
    // can book again
    const again = await bookShipment(sellerId, { orderId: order.id, courier: "tcs" }, actor);
    expect(again.courier).toBe("tcs");
  });

  it("refuses after pickup with the RTO warning", async () => {
    const { sellerId, actor, shipment } = await booked();
    await advanceMockShipment(sellerId, shipment.id, { to: "picked_up" });
    const e = await expectHttp(cancelShipment(sellerId, shipment.id, actor), 409, "RTO_WARNING");
    expect(e.message).toBe(RTO_WARNING_MESSAGE);
  });

  it("edits COD / weight / address before pickup (re-priced), locked after", async () => {
    const { sellerId, actor, shipment, order } = await booked({ courier: "tcs" });
    const edited = await editShipment(sellerId, shipment.id, { weightGrams: 2400, codAmount: 2500, destination: { line1: "Flat 9, Block 4", city: "Hyderabad" } }, actor);
    expect(edited).toMatchObject({ declaredWeightGrams: 2400, codAmount: 2500, destination: { city: "Hyderabad", line1: "Flat 9, Block 4" } });
    expect(edited.shippingCharge).toBeGreaterThan(shipment.shippingCharge);
    expect((await ledger(shipment.id, "shipping_charge"))[0].amount).toBe(edited.shippingCharge);
    expect((await Shipment.findById(shipment.id).lean())!.auditLog.at(-1)!.changes).toMatchObject({ codAmount: { from: 3000, to: 2500 } });
    await advanceMockShipment(sellerId, shipment.id, { to: "picked_up" });
    expect((await getOrder(sellerId, order.id)).status).toBe("shipped");
    const e = await expectHttp(editShipment(sellerId, shipment.id, { codAmount: 1 }, actor), 409, "SHIPMENT_LOCKED");
    expect(e.message).toBe(SHIPMENT_LOCKED_MESSAGE);
  });

  it("pickup request for many parcels; skips the ones not waiting", async () => {
    const seller = await shippingSeller();
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      const { order } = await confirmedOrder(seller.sellerId);
      ids.push((await bookShipment(seller.sellerId, { orderId: order.id, courier: i ? "tcs" : "leopards" }, seller.actor)).id);
    }
    const res = await requestPickup(seller.sellerId, ids, seller.actor);
    expect(res.requested).toBe(2);
    expect(res.shipments[0]).toMatchObject({ status: "pickup_scheduled", canRequestPickup: false, canCancel: true });
    expect(res.shipments[0].pickup.reference).toMatch(/^PU-/);
    const again = await requestPickup(seller.sellerId, ids, seller.actor);
    expect(again).toMatchObject({ requested: 0, skipped: [{ reason: "Pickup already requested" }, { reason: "Pickup already requested" }] });
  });
});

describe("tracking", () => {
  it("picked up → shipped, delivered → delivered + cod_expected with the payout cycle", async () => {
    const { sellerId, order, shipment } = await booked({ courier: "leopards" });
    await walk(sellerId, shipment.id, "picked_up", "in_transit", "out_for_delivery");
    expect((await getOrder(sellerId, order.id)).status).toBe("shipped");
    const delivered = await advanceMockShipment(sellerId, shipment.id, { to: "delivered" });
    expect((await getOrder(sellerId, order.id)).status).toBe("delivered");
    expect(delivered.events.map((e) => e.status)).toEqual(["delivered", "out_for_delivery", "in_transit", "picked_up", "booked"]);
    const [cod] = await ledger(shipment.id, "cod_expected");
    expect(cod).toMatchObject({ direction: "credit", amount: 3000, status: "pending" });
    const days = (cod.dueAt!.getTime() - new Date(delivered.deliveredAt!).getTime()) / 86_400_000;
    expect(days).toBe(10);
    expect(delivered.codRemittance).toMatchObject({ status: "pending", expectedAt: cod.dueAt!.toISOString() });
  });

  it("COD due date follows each courier's payout cycle", async () => {
    const cycles: Record<string, number> = {};
    for (const courier of ["postex", "mnp", "tcs"] as const) {
      const { sellerId, shipment } = await booked({ courier });
      const s = await walk(sellerId, shipment.id, "picked_up", "delivered");
      const [cod] = await ledger(shipment.id, "cod_expected");
      cycles[courier] = Math.round((cod.dueAt!.getTime() - new Date(s.deliveredAt!).getTime()) / 86_400_000);
    }
    expect(cycles).toEqual({ postex: 5, mnp: 15, tcs: 10 });
  });

  it("is idempotent: the same events twice change nothing", async () => {
    const { shipment } = await booked();
    const at = new Date(Date.now() + 1000);
    const events = [{ trackingNumber: shipment.trackingNumber!, status: "picked_up" as const, rawStatus: "Shipment Picked", at }];
    expect((await applyTrackingEvents(shipment.id, events, "webhook")).applied).toBe(1);
    expect((await applyTrackingEvents(shipment.id, events, "webhook")).applied).toBe(0);
    expect((await Shipment.findById(shipment.id).lean())!.trackingEvents).toHaveLength(2);
  });

  it("late older events are stored without moving the status back", async () => {
    const { sellerId, shipment } = await booked();
    await walk(sellerId, shipment.id, "picked_up", "delivered");
    await applyTrackingEvents(shipment.id, [{ trackingNumber: shipment.trackingNumber!, status: "in_transit", rawStatus: "Arrived at Station", at: new Date(Date.now() - 60_000) }], "webhook");
    expect((await Shipment.findById(shipment.id).lean())!.status).toBe("delivered");
  });

  it("Ready for Return → return_initiated + notification; re-attempt → shipped → delivered", async () => {
    const { sellerId, actor, order, shipment } = await booked({ courier: "leopards" });
    await walk(sellerId, shipment.id, "picked_up", "out_for_delivery");
    const rfr = await advanceMockShipment(sellerId, shipment.id, { to: "ready_for_return" });
    expect(rfr).toMatchObject({ status: "ready_for_return", needsDecision: true });
    expect((await getOrder(sellerId, order.id)).status).toBe("return_initiated");
    const notes = await Notification.find({ sellerId, type: "courier_return" }).lean();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ title: `Order ${order.orderNumber} failed delivery. Re-attempt or accept return?`, severity: "warning", data: { actions: ["reattempt", "accept_return"] } });

    const re = await requestReattempt(sellerId, shipment.id, actor);
    expect(re).toMatchObject({ reattempt: { method: "api" }, needsDecision: false, instructions: null });
    expect((await Notification.findById(notes[0]._id).lean())!.readAt).not.toBeNull();
    const back = await advanceMockShipment(sellerId, shipment.id);
    expect(back.status).toBe("out_for_delivery");
    expect((await getOrder(sellerId, order.id)).status).toBe("shipped");
    await advanceMockShipment(sellerId, shipment.id);
    expect((await getOrder(sellerId, order.id)).status).toBe("delivered");
  });

  it("re-attempt for couriers without an API: marked requested with instructions", async () => {
    const { sellerId, actor, shipment } = await booked({ courier: "tcs" });
    await walk(sellerId, shipment.id, "picked_up", "ready_for_return");
    // TCS shipments booked on the test courier still simulate; a real TCS booking can't call an API:
    await Shipment.updateOne({ _id: shipment.id }, { $set: { provider: "tcs" } });
    const re = await requestReattempt(sellerId, shipment.id, actor);
    expect(re.reattempt.method).toBe("manual");
    expect(re.instructions).toContain("TCS");
  });

  it("accept return → returned when the courier confirms; restock; return charge 50% (Leopards)", async () => {
    const { sellerId, actor, order, product, shipment } = await booked({ courier: "leopards" });
    const stock = (await Product.findById(product._id).lean())!.stockQuantity;
    await walk(sellerId, shipment.id, "picked_up", "ready_for_return");
    const accepted = await acceptReturn(sellerId, shipment.id, actor);
    expect(accepted.returnAcceptedAt).not.toBeNull();
    expect((await getOrder(sellerId, order.id)).status).toBe("return_initiated");
    await expectHttp(requestReattempt(sellerId, shipment.id, actor), 409);
    await advanceMockShipment(sellerId, shipment.id); // returning
    const returned = await advanceMockShipment(sellerId, shipment.id);
    expect(returned.status).toBe("returned");
    expect((await getOrder(sellerId, order.id)).status).toBe("returned");
    expect((await Product.findById(product._id).lean())!.stockQuantity).toBe(stock + 1);
    const [charge] = await ledger(shipment.id, "return_charge");
    expect(charge).toMatchObject({ direction: "debit", amount: Math.round(shipment.shippingCharge * 0.5) });
    expect(returned.returnCharge).toBe(charge.amount);
    expect(await ledger(shipment.id, "cod_expected")).toHaveLength(0);
  });

  it("return charge per courier: PostEx none, M&P contract %", async () => {
    const res: Record<string, number> = {};
    await loadRateCards();
    await CourierRateCard.updateOne({ courier: "mnp" }, { $set: { returnChargePercent: 40 } });
    for (const courier of ["postex", "mnp", "tcs"] as const) {
      const { sellerId, shipment } = await booked({ courier });
      await walk(sellerId, shipment.id, "picked_up", "ready_for_return", "returning", "returned");
      const entries = await ledger(shipment.id, "return_charge");
      res[courier] = entries[0]?.amount ?? 0;
      if (courier === "mnp") expect(res.mnp).toBe(Math.round(shipment.shippingCharge * 0.4));
      if (courier === "tcs") expect(res.tcs).toBe(Math.round(shipment.shippingCharge * 0.5));
    }
    expect(res.postex).toBe(0);
  });

  it("weight discrepancy: stores billed weight and charges the difference once", async () => {
    const { sellerId, shipment } = await booked({ courier: "tcs", weightGrams: 700 });
    const s = await advanceMockShipment(sellerId, shipment.id, { to: "picked_up", billedWeightGrams: 2600 });
    expect(s.billedWeightGrams).toBe(2600);
    expect(s.weightAdjustment).toBeGreaterThan(0);
    expect(s.problem).toContain("2.6 kg");
    const [adj] = await ledger(shipment.id, "weight_adjustment");
    expect(adj).toMatchObject({ direction: "debit", amount: s.weightAdjustment, metadata: { declaredWeightGrams: 700, billedWeightGrams: 2600 } });
    await advanceMockShipment(sellerId, shipment.id, { to: "in_transit", billedWeightGrams: 3000 });
    expect(await ledger(shipment.id, "weight_adjustment")).toHaveLength(1);
    expect((await listShipping(sellerId, { tab: "problems" })).shipments!.map((x) => x.id)).toContain(shipment.id);
  });

  it("a lost parcel leaves Problems once its claim is settled", async () => {
    const { sellerId, shipment, actor } = await booked({ courier: "tcs" });
    await advanceMockShipment(sellerId, shipment.id, { to: "picked_up" });
    await advanceMockShipment(sellerId, shipment.id, { to: "lost" });
    const ids = async (tab: "problems" | "delivered") => (await listShipping(sellerId, { tab })).shipments!.map((x) => x.id);
    expect(await ids("problems")).toContain(shipment.id);

    const claim = await createClaim(sellerId, { orderId: shipment.orderId, type: "lost_in_transit" }, actor);
    let row = (await listShipping(sellerId, { tab: "problems" })).shipments!.find((x) => x.id === shipment.id)!;
    expect(row).toMatchObject({ claimStatus: "open", problem: expect.stringMatching(/waiting for the courier/) });

    await resolveClaim(sellerId, claim.id, { outcome: "reimbursed", amount: 1000 }, actor);
    expect(await ids("problems")).not.toContain(shipment.id);
    expect(await ids("delivered")).toContain(shipment.id);
    row = (await listShipping(sellerId, { tab: "delivered" })).shipments!.find((x) => x.id === shipment.id)!;
    expect(row).toMatchObject({ status: "lost", claimStatus: "reimbursed", problem: null });
    expect((await listShipping(sellerId, { tab: "problems" })).counts.problems).toBe(0);
  });

  it("no adjustment when the billed weight isn't more than declared", async () => {
    const { sellerId, shipment } = await booked({ courier: "tcs", weightGrams: 700 });
    const s = await advanceMockShipment(sellerId, shipment.id, { to: "picked_up", billedWeightGrams: 650 });
    expect(s.weightAdjustment).toBe(0);
    expect(await ledger(shipment.id, "weight_adjustment")).toHaveLength(0);
  });

  it("webhook events match shipments by courier + tracking number", async () => {
    const { order, sellerId, shipment } = await booked({ courier: "leopards" });
    const res = await handleCourierEvents("leopards", [
      { trackingNumber: shipment.trackingNumber!, status: "picked_up", rawStatus: "Shipment Picked", at: new Date(Date.now() + 1000) },
      { trackingNumber: "UNKNOWN", status: "delivered", rawStatus: "Delivered", at: new Date() },
    ]);
    expect(res).toEqual({ received: 2, applied: 1, unknown: 1 });
    expect((await getOrder(sellerId, order.id)).status).toBe("shipped");
    expect((await handleCourierEvents("tcs", [{ trackingNumber: shipment.trackingNumber!, status: "delivered", rawStatus: "Delivered", at: new Date() }])).unknown).toBe(1);
  });
});

describe("cron sync", () => {
  it("polls real couriers and applies their events; skips fresh ones", async () => {
    vi.stubEnv("LEOPARDS_API_KEY", "k");
    vi.stubEnv("LEOPARDS_API_PASSWORD", "p");
    const fetch = vi.fn(async (url: string) => {
      if (url.includes("getAllCities")) return Response.json({ status: 1, city_list: [{ id: "1", name: "Karachi" }] });
      if (url.includes("bookPacket")) return Response.json({ status: 1, track_number: "LE900001" });
      return Response.json({ status: 1, packet_list: [{ track_number: "LE900001", booked_packet_status: "Delivered", "Tracking Detail": [{ Status: "Shipment Picked", Activity_datetime: "2026-12-01T05:00:00Z" }, { Status: "Delivered", Activity_datetime: "2026-12-02T05:00:00Z" }] }] });
    });
    vi.stubGlobal("fetch", fetch);
    const { sellerId, order, shipment } = await booked({ courier: "leopards" });
    expect(shipment).toMatchObject({ trackingNumber: "LE900001", testMode: false });
    const res = await syncShipments();
    expect(res.checked).toBeGreaterThanOrEqual(1);
    expect(res.updated).toBeGreaterThanOrEqual(1);
    expect((await getOrder(sellerId, order.id)).status).toBe("delivered");
    const calls = fetch.mock.calls.length;
    const again = await syncShipments();
    expect(again.checked).toBe(0);
    expect(fetch.mock.calls.length).toBe(calls);
  });

  it("cancels the booking of an order cancelled before pickup", async () => {
    const { sellerId, actor, order, shipment } = await booked();
    await cancelOrder(sellerId, order.id, actor, { reason: "changed mind" });
    const res = await syncShipments();
    expect(res.autoCancelled).toBeGreaterThanOrEqual(1);
    expect((await Shipment.findById(shipment.id).lean())!).toMatchObject({ status: "cancelled", isActive: false });
    expect((await ledger(shipment.id, "shipping_charge"))[0].status).toBe("cancelled");
  });
});

describe("lists and labels", () => {
  it("tabs: to book, booked, in transit, problems, delivered", async () => {
    const seller = await shippingSeller();
    const make = async () => (await confirmedOrder(seller.sellerId)).order;
    const [a, b, c, d, e] = [await make(), await make(), await make(), await make(), await make()];
    void a;
    const sb = await bookShipment(seller.sellerId, { orderId: b.id }, seller.actor);
    const sc = await bookShipment(seller.sellerId, { orderId: c.id }, seller.actor);
    const sd = await bookShipment(seller.sellerId, { orderId: d.id }, seller.actor);
    const se = await bookShipment(seller.sellerId, { orderId: e.id }, seller.actor);
    void sb;
    await walk(seller.sellerId, sc.id, "picked_up");
    await walk(seller.sellerId, sd.id, "picked_up", "ready_for_return");
    await walk(seller.sellerId, se.id, "picked_up", "delivered");
    const list = await listShipping(seller.sellerId, { tab: "to_book" });
    expect(list.counts).toEqual({ to_book: 1, booked: 1, in_transit: 1, problems: 1, delivered: 1 });
    expect(list.orders![0]).toMatchObject({ orderNumber: a.orderNumber, city: "Karachi", codAmount: 3000, cheapest: { courier: "postex" } });
    expect(JSON.stringify(list)).not.toMatch(/courierCost|markup/);
    const problems = await listShipping(seller.sellerId, { tab: "problems" });
    expect(problems.shipments![0]).toMatchObject({ id: sd.id, needsDecision: true });
    expect((await listShipping(seller.sellerId, { tab: "booked", search: b.orderNumber })).shipments).toHaveLength(1);
  });

  it("label data is seller-scoped", async () => {
    const { sellerId, shipment } = await booked();
    const label = await getLabelData(sellerId, shipment.id);
    expect(label).toMatchObject({ seller: { city: "Lahore", address: "Shop 12, Liberty Market" }, orderTotal: 3000, shipment: { codAmount: 3000 } });
    const other = await shippingSeller();
    await expectHttp(getLabelData(other.sellerId, shipment.id), 404);
  });

  it("order status changes keep working with transitionOrder after delivery", async () => {
    const { sellerId, order, shipment } = await booked();
    await walk(sellerId, shipment.id, "picked_up", "delivered");
    await transitionOrder(sellerId, order.id, "return_initiated", { type: "seller", id: sellerId.toString() });
    // A late "ready for return" for a delivered parcel doesn't touch the order (returns flow owns it).
    expect((await getOrder(sellerId, order.id)).status).toBe("return_initiated");
  });
});
