import { Types } from "mongoose";
import { beforeAll, describe, expect, it } from "vitest";

import * as exportRoute from "@/app/(backend)/api/analytics/export/route";
import * as homeRoute from "@/app/(backend)/api/analytics/home/route";
import * as reportsRoute from "@/app/(backend)/api/analytics/reports/route";
import { Conversation } from "@/models/Conversation";
import { Customer } from "@/models/Customer";
import { LedgerEntry } from "@/models/LedgerEntry";
import { Message } from "@/models/Message";
import { Order, type IOrder } from "@/models/Order";
import { Product } from "@/models/Product";
import { ReturnRequest } from "@/models/ReturnRequest";
import { Shipment } from "@/models/Shipment";
import { callRoute, createTestSeller, makeRequest, type TestUser } from "@/test/helpers";

import { getAttention, getHome, getReport, resolveRange } from "./index";

/** Fixed "now": 10 Dec 2026, 12:00 in Pakistan. */
const NOW = new Date("2026-12-10T12:00:00+05:00");
const pk = (s: string) => new Date(`${s}+05:00`);

let n = 0;
type Line = { productId: Types.ObjectId; name: string; unitPrice: number; quantity: number };
async function order(sellerId: Types.ObjectId, o: Partial<Omit<IOrder, "items">> & { at: Date; customerId: Types.ObjectId; items: Line[] }) {
  n += 1;
  const { at, items, ...rest } = o;
  const subtotal = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
  const doc = new Order({
    sellerId,
    orderNumber: `KRB-${2000 + n}`,
    customerSnapshot: { name: `Customer ${o.customerId.toString().slice(-3)}` },
    items: items.map((i) => ({ ...i, lineTotal: i.unitPrice * i.quantity })),
    subtotal,
    total: subtotal,
    channel: "manual",
    paymentMethod: "cod",
    status: "pending",
    shippingAddress: { line1: "House 1", city: "Lahore" },
    publicToken: `tok-${n}-${Date.now()}`,
    createdBy: { type: "seller", id: sellerId },
    ...rest,
    createdAt: at,
    updatedAt: at,
  });
  await doc.save({ timestamps: false });
  return doc;
}

let A: TestUser;
let B: TestUser;
const ids: Record<string, Types.ObjectId> = {};

beforeAll(async () => {
  A = await createTestSeller();
  B = await createTestSeller();
  const a = A.user._id;
  const mk = (name: string, sellerId = a) => Customer.create({ sellerId, name });
  const [c1, c2, c3, c4] = await Promise.all([mk("Ayesha"), mk("Bilal"), mk("Fatima"), mk("Hamza")]);
  const p1 = await Product.create({ sellerId: a, name: "Lawn suit", slug: "lawn", price: 3000, stockQuantity: 20, lowStockThreshold: 2 });
  const p2 = await Product.create({ sellerId: a, name: "Dupatta", slug: "dupatta", price: 2500, stockQuantity: 1, lowStockThreshold: 3 });
  await Product.create({ sellerId: a, name: "Draft item", slug: "draft", price: 100, stockQuantity: 0, status: "draft" });

  // Current 7-day window: 4 Dec 00:00 → 10 Dec 12:00 (PKT).
  await order(a, { at: pk("2026-12-10T09:00:00"), customerId: c1._id, channel: "whatsapp", items: [{ productId: p1._id, name: "Lawn suit", unitPrice: 3000, quantity: 1 }] });
  const o2 = await order(a, {
    at: pk("2026-12-09T23:59:30"), // a minute before midnight PKT (18:59 UTC): belongs to 9 Dec
    customerId: c2._id,
    channel: "instagram",
    paymentMethod: "jazzcash",
    status: "delivered",
    deliveredAt: pk("2026-12-10T00:00:30"), // just after midnight PKT: delivered "today"
    amountRefunded: 1000,
    createdBy: { type: "agent", id: null },
    items: [{ productId: p2._id, name: "Dupatta", unitPrice: 2500, quantity: 2 }],
  });
  await order(a, { at: pk("2026-12-05T10:00:00"), customerId: c1._id, status: "cancelled", items: [{ productId: p1._id, name: "Lawn suit", unitPrice: 2000, quantity: 1 }] });
  const o4 = await order(a, { at: pk("2026-12-04T00:00:00"), customerId: c3._id, channel: "whatsapp", status: "returned", items: [{ productId: p1._id, name: "Lawn suit", unitPrice: 4000, quantity: 1 }] });
  // Previous window: 27 Nov 00:00 → 3 Dec 12:00.
  await order(a, { at: pk("2026-12-03T10:00:00"), customerId: c2._id, channel: "whatsapp", status: "delivered", deliveredAt: pk("2026-12-03T11:00:00"), items: [{ productId: p1._id, name: "Lawn suit", unitPrice: 2500, quantity: 1 }] });
  // In neither window (after the previous window's cut-off).
  await order(a, { at: pk("2026-12-03T23:00:00"), customerId: c4._id, items: [{ productId: p1._id, name: "Lawn suit", unitPrice: 9999, quantity: 1 }] });

  // Another seller's order in the same window must never show up.
  const cb = await mk("Other", B.user._id);
  const pb = await Product.create({ sellerId: B.user._id, name: "Other product", slug: "other", price: 99999, stockQuantity: 0, lowStockThreshold: 5 });
  await order(B.user._id, { at: pk("2026-12-08T10:00:00"), customerId: cb._id, items: [{ productId: pb._id, name: "Other product", unitPrice: 99999, quantity: 1 }] });

  // AI chats.
  const conv1 = await Conversation.create({ sellerId: a, channelType: "whatsapp", customerHandle: "923001", handoff: true, handoffAt: pk("2026-12-09T10:00:00"), createdAt: pk("2026-12-08T10:00:00") });
  await Conversation.collection.updateOne({ _id: conv1._id }, { $set: { createdAt: pk("2026-12-08T10:00:00") } });
  const conv2 = await Conversation.create({ sellerId: a, channelType: "instagram", customerHandle: "ig-1" });
  await Conversation.collection.updateOne({ _id: conv2._id }, { $set: { createdAt: pk("2026-12-01T10:00:00") } });
  const msg = (conversationId: Types.ObjectId, direction: "inbound" | "outbound", sender: "customer" | "agent" | "seller", at: string) => ({ sellerId: a, conversationId, direction, sender, text: "x", createdAt: pk(at), updatedAt: pk(at) });
  await Message.insertMany(
    [
      msg(conv1._id, "inbound", "customer", "2026-12-08T10:00:00"),
      msg(conv1._id, "outbound", "agent", "2026-12-08T10:00:05"),
      msg(conv1._id, "inbound", "customer", "2026-12-08T10:05:00"),
      msg(conv1._id, "outbound", "agent", "2026-12-08T10:05:05"),
      msg(conv1._id, "outbound", "seller", "2026-12-09T11:00:00"),
      msg(conv2._id, "inbound", "customer", "2026-12-05T10:00:00"),
      msg(conv2._id, "outbound", "agent", "2026-11-28T10:00:00"), // previous window
    ],
    { timestamps: false } as never
  );

  // Parcels.
  const ship = (o: Partial<Record<string, unknown>>) => ({ sellerId: a, orderId: new Types.ObjectId(), destination: { line1: "x", city: "Karachi" }, declaredWeightGrams: 500, ...o });
  const s1 = new Shipment(ship({ orderId: o2._id, courier: "leopards", status: "delivered", shippingCharge: 300, pickedUpAt: pk("2026-12-07T00:00:00"), deliveredAt: pk("2026-12-10T00:00:30"), createdAt: pk("2026-12-06T10:00:00") }));
  const s2 = new Shipment(ship({ orderId: o4._id, courier: "tcs", status: "returned", shippingCharge: 250, returnCharge: 125, returnedAt: pk("2026-12-08T10:00:00"), createdAt: pk("2026-12-04T10:00:00") }));
  const s3 = new Shipment(ship({ courier: "tcs", status: "cancelled", isActive: false, shippingCharge: 999, createdAt: pk("2026-12-05T10:00:00") }));
  for (const s of [s1, s2, s3]) await s.save({ timestamps: false });

  await ReturnRequest.create({ sellerId: a, orderId: o2._id, customerId: c2._id, reason: "damaged", requestedBy: { type: "customer" }, createdAt: pk("2026-12-09T10:00:00") });
  await ReturnRequest.collection.updateMany({ sellerId: a }, { $set: { createdAt: pk("2026-12-09T10:00:00") } });

  // Money.
  await LedgerEntry.create([
    { sellerId: a, type: "cod_expected", direction: "credit", amount: 5000, status: "pending", occurredAt: pk("2026-11-01T10:00:00"), dueAt: pk("2026-11-15T10:00:00"), createdBy: { type: "system" } },
    { sellerId: a, type: "refund", direction: "debit", amount: 1000, status: "settled", occurredAt: pk("2026-12-09T10:00:00"), createdBy: { type: "seller" } },
    { sellerId: B.user._id, type: "refund", direction: "debit", amount: 777, status: "settled", occurredAt: pk("2026-12-09T10:00:00"), createdBy: { type: "seller" } },
  ]);
  Object.assign(ids, { c1: c1._id, c2: c2._id, p1: p1._id, p2: p2._id });
});

describe("resolveRange", () => {
  it("uses Pakistan midnight and an equal-length comparison period", () => {
    const r = resolveRange({ range: "7d" }, NOW);
    expect(r.from.toISOString()).toBe("2026-12-03T19:00:00.000Z");
    expect(r.previous.from.toISOString()).toBe("2026-11-26T19:00:00.000Z");
    expect(r.previous.to.toISOString()).toBe("2026-12-03T07:00:00.000Z");
    expect(r.buckets).toHaveLength(7);
    expect(r.buckets[0]).toBe("2026-12-04");
  });

  it("today is hourly and compares with yesterday up to the same time", () => {
    const r = resolveRange({ range: "today" }, NOW);
    expect(r.granularity).toBe("hour");
    expect(r.buckets).toHaveLength(24);
    expect(r.previous.label).toBe("Yesterday");
    expect(r.previous.to.toISOString()).toBe("2026-12-09T07:00:00.000Z");
  });

  it("this month compares with last month to the same day; long custom ranges are weekly", () => {
    const m = resolveRange({ range: "month" }, NOW);
    expect(m.fromDay).toBe("2026-12-01");
    expect(m.previous.fromDay).toBe("2026-11-01");
    expect(m.previous.toDay).toBe("2026-11-10");
    expect(resolveRange({ range: "90d" }, NOW).granularity).toBe("week");
    const c = resolveRange({ range: "custom", from: "2026-01-01", to: "2026-06-30" }, NOW);
    expect(c.granularity).toBe("week");
    expect(c.buckets[0]).toBe("2025-12-29"); // Monday of the first week
    const swapped = resolveRange({ range: "custom", from: "2026-12-09", to: "2026-12-01" }, NOW);
    expect([swapped.fromDay, swapped.toDay]).toEqual(["2026-12-01", "2026-12-09"]);
  });
});

describe("analytics reports", () => {
  it("sales: orders value vs delivered sales, AOV and comparison", async () => {
    const s = await getReport(A.user._id, "sales", { range: "7d" }, NOW);
    expect(s.totals.orders).toEqual({ value: 3, previous: 1, change: 200 });
    expect(s.totals.ordersValue).toEqual({ value: 3000 + 5000 + 4000, previous: 2500, change: 380 });
    expect(s.totals.cancelledOrders.value).toBe(1);
    expect(s.totals.aov.value).toBe(4000);
    expect(s.totals.deliveredSales).toEqual({ value: 4000, previous: 2500, change: 60 }); // 5000 − 1000 refunded; returned order excluded
    const day = (k: string) => s.series.find((p) => p.key === k)!;
    expect(day("2026-12-09").ordersValue).toBe(5000); // 23:59 PKT stays on the 9th
    expect(day("2026-12-10")).toMatchObject({ ordersValue: 3000, deliveredSales: 4000 });
    expect(day("2026-12-04").ordersValue).toBe(4000); // exactly midnight PKT
    expect(day("2026-12-05")).toMatchObject({ orders: 0, ordersValue: 0 });
    expect(day("2026-12-10").prevOrdersValue).toBe(2500); // aligned with 3 Dec
  });

  it("today: hourly buckets in Pakistan time", async () => {
    const s = await getReport(A.user._id, "sales", { range: "today" }, NOW);
    expect(s.totals.orders.value).toBe(1);
    expect(s.series.find((p) => p.key === "2026-12-10T09")?.ordersValue).toBe(3000);
    expect(s.totals.deliveredSales.value).toBe(4000);
  });

  it("orders: status mix, channels, payment methods and AI share", async () => {
    const o = await getReport(A.user._id, "orders", { range: "7d" }, NOW);
    expect(o.totals.orders.value).toBe(4);
    expect(o.totals.cancelRate.value).toBe(25);
    expect(o.totals.aiShare.value).toBe(33.3);
    expect(Object.fromEntries(o.byStatus.map((x) => [x.key, x.count]))).toEqual({ pending: 1, delivered: 1, cancelled: 1, returned: 1 });
    expect(o.byChannel.map((x) => [x.key, x.count])).toEqual([["whatsapp", 2], ["instagram", 1], ["manual", 1]]);
    expect(o.byChannel.find((x) => x.key === "whatsapp")?.previousCount).toBe(1);
    expect(o.byPayment.find((x) => x.key === "jazzcash")).toMatchObject({ count: 1, value: 5000 });
    expect(o.series.find((p) => p.key === "2026-12-10")).toMatchObject({ total: 1, whatsapp: 1 });
  });

  it("products: top by revenue and units (cancelled/returned excluded) and low stock", async () => {
    const p = await getReport(A.user._id, "products", { range: "7d" }, NOW);
    expect(p.topByRevenue.map((x) => [x.name, x.units, x.revenue])).toEqual([["Dupatta", 2, 5000], ["Lawn suit", 1, 3000]]);
    expect(p.topByUnits[0].name).toBe("Dupatta");
    expect(p.topByRevenue[1].previousRevenue).toBe(2500);
    expect(p.totals.unitsSold.value).toBe(3);
    expect(p.lowStock.map((x) => x.name)).toEqual(["Dupatta"]); // drafts and other sellers excluded
    expect(p.lowStock[0]).toMatchObject({ stockQuantity: 1, soldLast30Days: 2, daysLeft: 15 });
  });

  it("customers: new vs returning", async () => {
    const c = await getReport(A.user._id, "customers", { range: "7d" }, NOW);
    expect(c.totals.customers.value).toBe(3);
    expect(c.totals.newCustomers.value).toBe(2);
    expect(c.totals.returningCustomers.value).toBe(1);
    expect(c.totals.repeatRate.value).toBe(33.3);
    expect(c.totals.returningRevenue.value).toBe(5000);
    expect(c.topCustomers.find((x) => x.customerId === ids.c2.toString())).toMatchObject({ isNew: false, value: 5000 });
  });

  it("AI agent impact", async () => {
    const g = await getReport(A.user._id, "agent", { range: "7d" }, NOW);
    expect(g.totals.chats.value).toBe(2);
    expect(g.totals.newChats.value).toBe(1);
    expect(g.totals.customerMessages.value).toBe(3);
    expect(g.totals.aiMessages).toMatchObject({ value: 2, previous: 1 });
    expect(g.totals.aiOrders.value).toBe(1);
    expect(g.totals.aiOrdersValue.value).toBe(5000);
    expect(g.totals.handoffRate.value).toBe(50);
    expect(g.totals.aiReplyShare.value).toBe(66.7);
  });

  it("shipping & returns: RTO rate, delivery days, cost per parcel by courier, return reasons", async () => {
    const s = await getReport(A.user._id, "shipping", { range: "7d" }, NOW);
    expect(s.totals.booked.value).toBe(2); // cancelled booking excluded
    expect(s.totals.rtoRate.value).toBe(50);
    expect(s.totals.avgDeliveryDays.value).toBe(3);
    expect(s.totals.avgCost.value).toBe(275);
    expect(s.couriers.find((c) => c.courier === "tcs")).toMatchObject({ booked: 1, returned: 1, rtoRate: 100, totalCost: 375 });
    expect(s.couriers.find((c) => c.courier === "leopards")).toMatchObject({ delivered: 1, avgDeliveryDays: 3, avgCost: 300 });
    expect(s.returnReasons).toEqual([{ reason: "damaged", label: "Item arrived damaged", count: 1, share: 100 }]);
    expect(s.totals.returnRate.value).toBe(100);
  });

  it("money comes from the ledger summary; COD outstanding is all-time", async () => {
    const m = await getReport(A.user._id, "money", { range: "7d" }, NOW);
    expect(m.period.refunds).toBe(1000);
    expect(m.codOutstanding).toBe(5000);
    expect(m.codOverdue).toBe(5000);
  });

  it("never mixes sellers", async () => {
    const s = await getReport(B.user._id, "sales", { range: "7d" }, NOW);
    expect(s.totals.ordersValue.value).toBe(99999);
    const m = await getReport(B.user._id, "money", { range: "7d" }, NOW);
    expect(m.period.refunds).toBe(777);
    expect(m.codOutstanding).toBe(0);
  });
});

describe("dashboard home", () => {
  it("lists what needs attention with counts and links", async () => {
    const items = await getAttention(A.user._id, NOW);
    const byKind = Object.fromEntries(items.map((i) => [i.kind, i]));
    expect(byKind.confirm.count).toBe(2); // two pending orders
    expect(byKind.confirm.href).toBe("/dashboard/orders?status=pending");
    expect(byKind.low_stock.count).toBe(1);
    expect(byKind.cod_overdue.amount).toBe(5000);
    expect(byKind.chats).toBeUndefined(); // the seller replied after the last customer message
  });

  it("a brand-new seller gets the setup checklist", async () => {
    const fresh = await createTestSeller();
    const home = await getHome(fresh.user._id, "7d", NOW);
    expect(home.isNew).toBe(true);
    expect(home.setup.map((s) => [s.key, s.done])).toEqual([["product", false], ["channel", false], ["order", false]]);
    expect(home.attention).toEqual([]);
    const rich = await getHome(A.user._id, "7d", NOW);
    expect(rich.isNew).toBe(false);
    expect(rich.recentOrders[0].orderNumber).toBeTruthy();
    expect(rich.topProducts[0].name).toBe("Dupatta");
  });
});

describe("analytics API", () => {
  it("needs a seller session and validates the report name", async () => {
    expect((await callRoute(reportsRoute.GET, makeRequest("/api/analytics/reports?report=sales"))).status).toBe(401);
    const bad = await callRoute(reportsRoute.GET, makeRequest("/api/analytics/reports?report=nope", { cookie: A.cookie }));
    expect(bad.status).toBe(400);
  });

  it("returns only the caller's data", async () => {
    const res = await callRoute(reportsRoute.GET, makeRequest("/api/analytics/reports?report=orders&range=90d", { cookie: B.cookie }));
    expect(res.status).toBe(200);
    expect(res.body.data.totals.orders.value).toBe(1);
    const home = await callRoute(homeRoute.GET, makeRequest("/api/analytics/home?range=30d", { cookie: B.cookie }));
    expect(home.status).toBe(200);
    expect(home.body.data.recentOrders.map((o: { customerName: string }) => o.customerName)).toHaveLength(1);
  });

  it("exports a report as CSV", async () => {
    const res = await callRoute(exportRoute.GET, makeRequest("/api/analytics/export?report=shipping&range=90d", { cookie: A.cookie }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/csv/);
    expect(res.headers.get("content-disposition")).toMatch(/karobar-shipping-/);
    expect(String(res.body).split("\r\n")[0]).toContain('"Courier"');
  });
});
