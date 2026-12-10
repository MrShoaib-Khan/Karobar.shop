import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as digestRoute from "@/app/(backend)/api/cron/notifications/digest/route";
import * as emailsRoute from "@/app/(backend)/api/cron/notifications/emails/route";
import * as itemRoute from "@/app/(backend)/api/notifications/[id]/route";
import * as prefsRoute from "@/app/(backend)/api/notifications/preferences/route";
import * as readAllRoute from "@/app/(backend)/api/notifications/read-all/route";
import * as listRoute from "@/app/(backend)/api/notifications/route";
import { NOTIFICATION_TYPES } from "@/constants/users";
import { EmailError, RESEND_ENDPOINT, clearEmailOutbox, emailOutbox, emailProvider, sendEmail } from "@/lib/email";
import { Notification } from "@/models/Notification";
import { User } from "@/models/User";
import { createOrder } from "@/services/orders";
import { makeProduct, orderInput, sellerActor } from "@/services/orders/test-fixtures";
import { notifySeller } from "@/services/returns/notify";
import { callRoute, createTestSeller, makeRequest } from "@/test/helpers";

import { dispatchEmail, flushEmailOutbox, getPreferences, listNotifications, markAllRead, notify, sendDailyDigests, toNotificationDTO, unreadCount, updatePreferences } from "./index";

beforeEach(() => clearEmailOutbox());
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("notify()", () => {
  it("stores a notification, dedupes by key and counts unread", async () => {
    const s = await createTestSeller();
    const a = await notify(s.user._id, { type: "system", title: "Hello", body: "First", dedupeKey: "hello:1" });
    const b = await notify(s.user._id, { type: "system", title: "Hello again", dedupeKey: "hello:1" });
    expect(a.created).toBe(true);
    expect(b).toMatchObject({ created: false, emailed: false });
    expect(await Notification.countDocuments({ sellerId: s.user._id })).toBe(1);
    await notify(s.user._id, { type: "low_stock", title: "Low" });
    expect(await unreadCount(s.user._id)).toBe(2);
    // Same key for another seller is a different notification.
    const other = await createTestSeller();
    expect((await notify(other.user._id, { type: "system", title: "Hello", dedupeKey: "hello:1" })).created).toBe(true);
  });

  it("emails high-priority types by default, respects preferences and never emails twice", async () => {
    const s = await createTestSeller();
    const r = await notify(s.user._id, { type: "new_order", title: "New order KRB-1001 — Rs 3,000", link: "/dashboard/orders/abc" });
    expect(r.emailed).toBe(true);
    expect(emailOutbox()).toHaveLength(1);
    expect(emailOutbox()[0]).toMatchObject({ to: s.user.email });
    expect(emailOutbox()[0].subject).toContain("New order KRB-1001");
    expect(emailOutbox()[0].html).toContain("View order");
    expect(await dispatchEmail(r.id!)).toBe("already_handled");

    // Low stock: in-app only by default.
    expect((await notify(s.user._id, { type: "low_stock", title: "Lawn is low" })).emailed).toBe(false);
    // Turn new-order emails off.
    await updatePreferences(s.user._id, { email: { orders: false } });
    expect((await notify(s.user._id, { type: "new_order", title: "New order 2" })).emailed).toBe(false);
    expect(emailOutbox()).toHaveLength(1);
    expect(await Notification.countDocuments({ sellerId: s.user._id, emailStatus: "skipped" })).toBe(2);
  });

  it("skips email when the account has no address", async () => {
    const s = await createTestSeller({ email: null });
    expect((await notify(s.user._id, { type: "payment_received", title: "Rs 3,000 received" })).emailed).toBe(false);
    expect((await getPreferences(s.user._id)).emailAddress).toBeNull();
  });
});

describe("existing producers", () => {
  it("orders and stock alerts render with icons and deep links, and the outbox emails the new order", async () => {
    const s = await createTestSeller();
    const p = await makeProduct(s.user._id, { name: "Lawn suit", stockQuantity: 3, lowStockThreshold: 2 });
    const order = await createOrder(s.user._id, orderInput([{ productId: p._id.toString(), quantity: 2 }]), sellerActor(s.user._id));
    const { items } = await listNotifications(s.user._id);
    const byType = Object.fromEntries(items.map((i) => [i.type, i]));
    expect(byType.new_order).toMatchObject({ icon: "order", priority: "high", link: `/dashboard/orders/${order.id}`, linkLabel: "View order", group: "orders" });
    expect(byType.low_stock).toMatchObject({ icon: "stock_low", severity: "warning", link: `/dashboard/products?edit=${p._id.toString()}`, linkLabel: "Update stock" });

    // Producers write inside transactions: the outbox cron sends the email.
    const res = await flushEmailOutbox();
    expect(res.sent).toBe(1);
    expect(emailOutbox().map((m) => m.subject)).toEqual([expect.stringContaining("New order")]);
    expect((await flushEmailOutbox()).checked).toBe(0);
  });

  it("returns, shipping, payments and unknown shapes all normalise safely", async () => {
    const s = await createTestSeller();
    await notifySeller(s.user._id, { title: "Return request — KRB-1002", link: "/dashboard/returns/64b000000000000000000001", data: { returnRequestId: "64b000000000000000000001" } });
    const shapes = [
      { type: "courier_return", severity: "warning", title: "Order KRB-1003 failed delivery. Re-attempt or accept return?", link: "/dashboard/orders/64b000000000000000000002", data: { orderId: "64b000000000000000000002", actions: ["reattempt", "accept_return"] } },
      { type: "order_status", severity: "error", title: "Order KRB-1004 was reported lost by the courier", link: "/dashboard/orders/64b000000000000000000003" },
      { type: "payment_proof", severity: "info", title: "Payment screenshot for KRB-1005", link: "/dashboard/payments?tab=proofs" },
      { type: "payment_received", severity: "success", title: "Rs 3,000 received for KRB-1006", link: null, data: { orderId: "64b000000000000000000004" } },
      { type: "handoff", title: "A chat needs you", link: "https://evil.example/phish" },
      { type: "channel_error", title: "WhatsApp disconnected", link: "//evil.example" },
    ];
    await Notification.insertMany(shapes.map((x) => ({ sellerId: s.user._id, ...x })));
    const { items, unread } = await listNotifications(s.user._id, { limit: 50 });
    expect(unread).toBe(7);
    const by = Object.fromEntries(items.map((i) => [i.type, i]));
    expect(by.return_requested).toMatchObject({ icon: "return", link: "/dashboard/returns/64b000000000000000000001", linkLabel: "Review return" });
    expect(by.courier_return).toMatchObject({ icon: "truck", priority: "high", group: "deliveries" });
    expect(by.order_status).toMatchObject({ priority: "high", severity: "error", group: "deliveries" });
    expect(by.payment_proof).toMatchObject({ icon: "receipt", linkLabel: "Check screenshot" });
    expect(by.payment_received.link).toBe("/dashboard/orders/64b000000000000000000004");
    expect(by.handoff.link).toBe("/dashboard/inbox?filter=attention");
    expect(by.channel_error.link).toBe("/dashboard/channels");

    // Every type has an icon, a group and an in-app link even with no data.
    for (const type of NOTIFICATION_TYPES) {
      const dto = toNotificationDTO({ _id: s.user._id, type, title: "", createdAt: new Date() });
      expect(dto.icon, type).toBeTruthy();
      expect(dto.link.startsWith("/dashboard"), type).toBe(true);
      expect(dto.title).toBe("Update");
    }
  });
});

describe("notifications API", () => {
  it("lists, filters, marks read and marks all read (only your own)", async () => {
    const s = await createTestSeller();
    const intruder = await createTestSeller();
    for (const [type, title] of [["new_order", "A"], ["low_stock", "B"], ["out_of_stock", "C"]] as const) await notify(s.user._id, { type, title });
    const list = await callRoute(listRoute.GET, makeRequest("/api/notifications?limit=10", { cookie: s.cookie }));
    expect(list.status).toBe(200);
    expect(list.body.data).toMatchObject({ total: 3, unread: 3 });
    const stock = await callRoute(listRoute.GET, makeRequest("/api/notifications?group=stock", { cookie: s.cookie }));
    expect(stock.body.data.items.map((i: { title: string }) => i.title).sort()).toEqual(["B", "C"]);

    const id = list.body.data.items[0].id;
    const blocked = await callRoute(itemRoute.PATCH, makeRequest(`/api/notifications/${id}`, { method: "PATCH", cookie: intruder.cookie, body: { read: true } }), { id });
    expect(blocked.status).toBe(404);
    const read = await callRoute(itemRoute.PATCH, makeRequest(`/api/notifications/${id}`, { method: "PATCH", cookie: s.cookie, body: { read: true } }), { id });
    expect(read.body.data).toMatchObject({ notification: { id, read: true }, unread: 2 });
    const unreadOnly = await callRoute(listRoute.GET, makeRequest("/api/notifications?filter=unread", { cookie: s.cookie }));
    expect(unreadOnly.body.data.total).toBe(2);

    const all = await callRoute(readAllRoute.POST, makeRequest("/api/notifications/read-all", { method: "POST", cookie: s.cookie }));
    expect(all.body.data).toEqual({ updated: 2, unread: 0 });
    expect((await markAllRead(intruder.user._id)).updated).toBe(0);
  });

  it("preferences: in-app always, email per group, daily digest", async () => {
    const s = await createTestSeller();
    const get = await callRoute(prefsRoute.GET, makeRequest("/api/notifications/preferences", { cookie: s.cookie }));
    expect(get.body.data.email).toMatchObject({ orders: true, deliveries: true, payments: true, stock: false });
    expect(get.body.data.dailyDigest).toBe(false);
    const put = await callRoute(prefsRoute.PUT, makeRequest("/api/notifications/preferences", { method: "PUT", cookie: s.cookie, body: { email: { stock: true }, dailyDigest: true } }));
    expect(put.status).toBe(200);
    expect(put.body.data.email).toMatchObject({ orders: true, stock: true });
    expect(put.body.data.dailyDigest).toBe(true);
    const bad = await callRoute(prefsRoute.PUT, makeRequest("/api/notifications/preferences", { method: "PUT", cookie: s.cookie, body: { email: { orders: "yes" } } }));
    expect(bad.status).toBe(400);
  });
});

describe("email adapter", () => {
  it("uses the console outbox without a key", async () => {
    const res = await sendEmail({ to: "a@example.com", subject: "Hi\nthere", text: "x" });
    expect(res).toEqual({ provider: "console", id: null });
    expect(emailOutbox()[0].subject).toBe("Hi there");
    await expect(sendEmail({ to: "not-an-email", subject: "x", text: "x" })).rejects.toBeInstanceOf(EmailError);
  });

  it("sends through Resend with fetch when RESEND_API_KEY is set", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test_123");
    vi.stubEnv("EMAIL_FROM", "Karobar <alerts@karobar.shop>");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "email_1" }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await sendEmail({ to: "seller@example.com", subject: "New order", text: "Body", html: "<p>Body</p>" });
    expect(res).toEqual({ provider: "resend", id: "email_1" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(RESEND_ENDPOINT);
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer re_test_123");
    expect(JSON.parse(String(init.body))).toMatchObject({ from: "Karobar <alerts@karobar.shop>", to: ["seller@example.com"], subject: "New order", html: "<p>Body</p>" });
    expect(emailOutbox()).toHaveLength(0);

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ message: "Domain not verified" }), { status: 403 }));
    await expect(sendEmail({ to: "seller@example.com", subject: "x", text: "x" })).rejects.toThrow(/Domain not verified/);
  });

  it("EMAIL_PROVIDER: console forces the outbox, resend needs a key, production without a key is NOT_CONFIGURED", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test_123");
    vi.stubEnv("EMAIL_PROVIDER", "console");
    expect(emailProvider()).toBe("console");
    expect((await sendEmail({ to: "a@example.com", subject: "x", text: "x" })).provider).toBe("console");

    vi.stubEnv("EMAIL_PROVIDER", "resend");
    vi.stubEnv("RESEND_API_KEY", "");
    expect(emailProvider()).toBeNull();
    await expect(sendEmail({ to: "a@example.com", subject: "x", text: "x" })).rejects.toMatchObject({ code: "NOT_CONFIGURED" });

    vi.stubEnv("EMAIL_PROVIDER", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(emailProvider()).toBeNull();
    await expect(sendEmail({ to: "a@example.com", subject: "x", text: "x" })).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
    vi.stubEnv("RESEND_API_KEY", "re_live");
    expect(emailProvider()).toBe("resend");
  });

  it("is the only email sender: admin messages and lead alerts use it too", async () => {
    const { deliver } = await import("@/services/admin/messaging");
    const res = await deliver({ email: "seller@example.com" }, { subject: "Your invite", text: "Hi" }, { sms: false, email: true });
    expect(res.email).toBe("sent");
    expect(emailOutbox().at(-1)).toMatchObject({ to: "seller@example.com", subject: "Your invite" });

    vi.stubEnv("ADMIN_NOTIFY_EMAIL", "founders@example.com");
    const { notifyAdmins } = await import("@/services/contact/notify");
    expect(await notifyAdmins({ subject: "New lead", text: "Hina", sms: "Hina" })).toBe(true);
    expect(emailOutbox().at(-1)).toMatchObject({ to: "founders@example.com", subject: "New lead" });
  });

  it("a failed send marks the notification failed instead of throwing", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test_123");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    const s = await createTestSeller();
    const r = await notify(s.user._id, { type: "new_order", title: "New order" });
    expect(r).toMatchObject({ created: true, emailed: false });
    expect((await Notification.findById(r.id).lean())?.emailStatus).toBe("failed");
  });
});

describe("daily digest", () => {
  it("cron routes need the CRON_SECRET bearer token", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await callRoute(digestRoute.POST, makeRequest("/api/cron/notifications/digest", { method: "POST" }))).status).toBe(503);
    vi.stubEnv("CRON_SECRET", "cron-1");
    expect((await callRoute(digestRoute.POST, makeRequest("/api/cron/notifications/digest", { method: "POST", headers: { authorization: "Bearer nope" } }))).status).toBe(401);
    expect((await callRoute(emailsRoute.GET, makeRequest("/api/cron/notifications/emails"))).status).toBe(401);
    const ok = await callRoute(digestRoute.POST, makeRequest("/api/cron/notifications/digest", { method: "POST", headers: { authorization: "Bearer cron-1" } }));
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ sent: expect.any(Number) });
    expect((await callRoute(emailsRoute.GET, makeRequest("/api/cron/notifications/emails", { headers: { authorization: "Bearer cron-1" } }))).status).toBe(200);
  });

  it("sends one digest per day to sellers who opted in", async () => {
    const now = new Date("2030-01-05T03:00:00Z"); // 08:00 PKT
    const on = await createTestSeller();
    const off = await createTestSeller();
    await updatePreferences(on.user._id, { dailyDigest: true });
    for (const s of [on, off]) await notify(s.user._id, { type: "low_stock", title: "Lawn suit is running low" }, { now: new Date(now.getTime() - 3600_000) });
    clearEmailOutbox();

    const first = await sendDailyDigests({ now });
    const mine = emailOutbox().filter((m) => m.to === on.user.email);
    expect(first.sent).toBeGreaterThanOrEqual(1);
    expect(mine).toHaveLength(1);
    expect(mine[0].text).toContain("Lawn suit is running low");
    expect(emailOutbox().some((m) => m.to === off.user.email)).toBe(false);
    expect((await User.findById(on.user._id).lean())?.notificationPrefs?.lastDigestOn).toBe("2030-01-05");

    await sendDailyDigests({ now: new Date(now.getTime() + 3600_000) });
    expect(emailOutbox().filter((m) => m.to === on.user.email)).toHaveLength(1);
  });
});
