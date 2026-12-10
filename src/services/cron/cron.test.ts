import { Types } from "mongoose";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { GET as codGET, POST as codPOST } from "@/app/(backend)/api/cron/payments/cod-overdue/route";
import { GET as slaGET, POST as slaPOST } from "@/app/(backend)/api/cron/orders/sla/route";
import { LedgerEntry } from "@/models/LedgerEntry";
import { Notification } from "@/models/Notification";
import { Order } from "@/models/Order";
import { Product } from "@/models/Product";
import { Refund } from "@/models/Refund";
import { User } from "@/models/User";
import { placeOrder, setupSeller } from "@/services/returns/test-fixtures";
import { callRoute, makeRequest } from "@/test/helpers";

import { notifyOverdueCod } from "./cod-overdue";
import { autoCancelUnconfirmedOrders } from "./orders-sla";

const SECRET = "cron-test-secret";
const HOUR = 60 * 60 * 1000;
const auth = { authorization: `Bearer ${SECRET}` };

beforeEach(() => {
  process.env.CRON_SECRET = SECRET;
});
afterEach(() => {
  delete process.env.CRON_SECRET;
});

async function stockOf(ids: Types.ObjectId[]) {
  return (await Product.find({ _id: { $in: ids } }, { stockQuantity: 1 }).sort({ _id: 1 }).lean()).map((p) => p.stockQuantity);
}

describe("cron auth", () => {
  it.each([
    ["sla GET", slaGET],
    ["sla POST", slaPOST],
    ["cod GET", codGET],
    ["cod POST", codPOST],
  ])("%s needs the Bearer secret", async (_name, handler) => {
    expect((await callRoute(handler, makeRequest("/api/cron/x"))).status).toBe(401);
    expect((await callRoute(handler, makeRequest("/api/cron/x", { headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
    expect((await callRoute(handler, makeRequest("/api/cron/x", { headers: { authorization: SECRET } }))).status).toBe(401);
    const res = await callRoute(handler, makeRequest("/api/cron/x", { headers: auth }));
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it("answers 503 when CRON_SECRET is not set", async () => {
    delete process.env.CRON_SECRET;
    const res = await callRoute(slaGET, makeRequest("/api/cron/orders/sla", { headers: { authorization: "Bearer " } }));
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("CRON_NOT_CONFIGURED");
  });
});

describe("orders SLA cron", () => {
  it("cancels only pending orders past confirmBy, restocks, notifies, and is idempotent", async () => {
    const { sellerId } = await setupSeller();
    const late = await placeOrder(sellerId, { upTo: "pending" });
    const fresh = await placeOrder(sellerId, { upTo: "pending" });
    const confirmed = await placeOrder(sellerId, { upTo: "confirmed" });
    const past = new Date(Date.now() - HOUR);
    await Order.updateMany({ _id: { $in: [late.order.id, confirmed.order.id] } }, { $set: { confirmBy: past } });

    expect(await stockOf(late.products)).toEqual([8, 9]);

    const res = await callRoute(slaGET, makeRequest("/api/cron/orders/sla", { headers: auth }));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ cancelled: 1, failed: 0, orderNumbers: [late.order.orderNumber] });

    const after = await Order.findById(late.order.id).lean();
    expect(after!.status).toBe("cancelled");
    expect(after!.cancelReason).toMatch(/Not confirmed within 24 hours/);
    expect(after!.statusHistory.at(-1)!.by.type).toBe("system");
    expect(await stockOf(late.products)).toEqual([10, 10]);

    expect((await Order.findById(fresh.order.id).lean())!.status).toBe("pending");
    expect((await Order.findById(confirmed.order.id).lean())!.status).toBe("confirmed");

    const notes = await Notification.find({ sellerId, "data.reason": "sla_expired" }).lean();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ type: "order_status", link: `/dashboard/orders/${late.order.id}` });
    expect(notes[0].title).toContain(late.order.orderNumber);

    // Second run: nothing left to do, nothing doubled.
    const again = await callRoute(slaPOST, makeRequest("/api/cron/orders/sla", { method: "POST", headers: auth }));
    expect(again.body.data).toMatchObject({ checked: 0, cancelled: 0 });
    expect(await stockOf(late.products)).toEqual([10, 10]);
    expect(await Notification.countDocuments({ sellerId, "data.reason": "sla_expired" })).toBe(1);
  });

  it("creates a refund record for prepaid orders and respects the seller's switch and SLA", async () => {
    const { sellerId } = await setupSeller();
    await User.updateOne({ _id: sellerId }, { $set: { "settings.confirmSlaHours": 48 } });
    const prepaid = await placeOrder(sellerId, { upTo: "pending", paymentMethod: "bank_transfer" });
    await Order.updateOne({ _id: prepaid.order.id }, { $set: { confirmBy: new Date(Date.now() - HOUR) } });

    const { sellerId: optedOut } = await setupSeller();
    await User.updateOne({ _id: optedOut }, { $set: { "settings.autoCancelUnconfirmed": false } });
    const kept = await placeOrder(optedOut, { upTo: "pending" });
    await Order.updateOne({ _id: kept.order.id }, { $set: { confirmBy: new Date(Date.now() - HOUR) } });

    const result = await autoCancelUnconfirmedOrders();
    expect(result).toMatchObject({ cancelled: 1, refunds: 1 });
    expect((await Order.findById(prepaid.order.id).lean())!.cancelReason).toMatch(/2 days/);
    const refund = await Refund.findOne({ orderId: prepaid.order.id }).lean();
    expect(refund).toMatchObject({ amount: prepaid.order.total, status: "pending", source: "cancellation" });
    expect((await Notification.findOne({ sellerId, "data.reason": "sla_expired" }).lean())!.body).toMatch(/refund/);

    expect((await Order.findById(kept.order.id).lean())!.status).toBe("pending");
  });
});

describe("COD overdue cron", () => {
  async function codEntry(sellerId: Types.ObjectId, overrides: Record<string, unknown> = {}) {
    return LedgerEntry.create({
      sellerId,
      type: "cod_expected",
      direction: "credit",
      amount: 5000,
      status: "pending",
      courier: "tcs",
      orderId: new Types.ObjectId(),
      dueAt: new Date(Date.now() - 2 * 24 * HOUR),
      occurredAt: new Date(Date.now() - 12 * 24 * HOUR),
      createdBy: { type: "system", id: null },
      ...overrides,
    });
  }

  it("notifies once per overdue entry, grouped per seller", async () => {
    const { sellerId } = await setupSeller();
    const { sellerId: other } = await setupSeller();
    const a = await codEntry(sellerId);
    const b = await codEntry(sellerId, { courier: "leopards", amount: 3000, settledAmount: 1000, metadata: { payoutCycleDays: 10 } });
    await codEntry(sellerId, { dueAt: new Date(Date.now() + 24 * HOUR) }); // not due yet
    await codEntry(sellerId, { status: "settled", settledAmount: 5000 }); // paid
    await codEntry(other);

    const res = await callRoute(codGET, makeRequest("/api/cron/payments/cod-overdue", { headers: auth }));
    expect(res.body.data).toMatchObject({ found: 3, notified: 3, sellers: 2, failed: 0 });

    const notes = await Notification.find({ sellerId, type: "cod_overdue" }).lean();
    expect(notes).toHaveLength(1);
    expect(notes[0].title).toBe("2 COD payments are late — Rs 7,000");
    expect(notes[0].body).toContain("TCS (1)");
    expect(notes[0].body).toContain("Leopards Courier (1)");
    expect((notes[0].data as { entryIds: string[] }).entryIds.sort()).toEqual([a.id, b.id].sort());
    expect((await LedgerEntry.findById(b.id).lean())!.metadata).toMatchObject({ payoutCycleDays: 10, overdueNotifiedAt: expect.any(Date) });

    // Next run: the same entries are not alerted again; a newly overdue one is.
    expect(await notifyOverdueCod()).toMatchObject({ found: 0, notified: 0 });
    await codEntry(sellerId, { amount: 1200 });
    expect(await notifyOverdueCod()).toMatchObject({ found: 1, notified: 1 });
    const all = await Notification.find({ sellerId, type: "cod_overdue" }).sort({ createdAt: 1 }).lean();
    expect(all.map((n) => n.title)).toEqual(["2 COD payments are late — Rs 7,000", "1 COD payment is late — Rs 1,200"]);
    expect(await Notification.countDocuments({ sellerId: other, type: "cod_overdue" })).toBe(1);
  });

  it("two runs at once alert each entry only once", async () => {
    const { sellerId } = await setupSeller();
    for (let i = 0; i < 4; i++) await codEntry(sellerId);
    const [x, y] = await Promise.all([notifyOverdueCod(), notifyOverdueCod()]);
    expect(x.notified + y.notified).toBe(4);
    const notes = await Notification.find({ sellerId, type: "cod_overdue" }).lean();
    expect(notes.flatMap((n) => (n.data as { entryIds: string[] }).entryIds)).toHaveLength(4);
  });
});
