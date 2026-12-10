import { afterEach, describe, expect, it } from "vitest";

import { POST as approveRoute } from "@/app/(backend)/api/returns/[id]/approve/route";
import { GET as returnRoute } from "@/app/(backend)/api/returns/[id]/route";
import { GET as listRoute } from "@/app/(backend)/api/returns/route";
import { GET as orderReturnsRoute } from "@/app/(backend)/api/returns/order/[orderId]/route";
import { GET as policyGet, PUT as policyPut } from "@/app/(backend)/api/return-policy/route";
import { POST as completeRoute } from "@/app/(backend)/api/refunds/[id]/complete/route";
import { GET as refundsRoute } from "@/app/(backend)/api/refunds/route";
import { POST as otpRoute } from "@/app/(backend)/api/track/[token]/otp/route";
import { POST as submitRoute } from "@/app/(backend)/api/track/[token]/returns/route";
import { GET as trackRoute } from "@/app/(backend)/api/track/[token]/route";
import { POST as verifyRoute } from "@/app/(backend)/api/track/[token]/verify/route";
import { POST as cancelRoute } from "@/app/(backend)/api/orders/[id]/cancel/route";
import { clearSmsOutbox, smsOutbox } from "@/lib/sms";
import { Order } from "@/models/Order";
import { Refund } from "@/models/Refund";
import { placeOrder, pngFile, setupSeller } from "@/services/returns/test-fixtures";
import { callRoute, makeRequest } from "@/test/helpers";

let ipSeq = 0;
const newIp = () => `10.44.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`;

afterEach(() => clearSmsOutbox());

async function tokenFor(orderId: string) {
  return (await Order.findById(orderId).lean())!.publicToken;
}

async function verifiedCookie(token: string, ip = newIp()) {
  const sent = await callRoute(otpRoute, makeRequest(`/api/track/${token}/otp`, { method: "POST", headers: { "x-forwarded-for": ip } }), { token });
  expect(sent.status).toBe(200);
  const res = await callRoute(verifyRoute, makeRequest(`/api/track/${token}/verify`, { body: { code: sent.body.data.devCode }, headers: { "x-forwarded-for": ip } }), { token });
  expect(res.status).toBe(200);
  const header = res.res.headers.getSetCookie().find((c) => c.startsWith("karobar_track="))!;
  expect(header).toMatch(/HttpOnly/i);
  expect(header).toContain(`Path=/api/track/${token}`);
  return header.split(";")[0];
}

describe("public tracking page API", () => {
  it("shows the order by token only, with masked contact data and no internal fields", async () => {
    const { sellerId } = await setupSeller();
    const { order } = await placeOrder(sellerId, { upTo: "shipped", phone: "0300 7654321" });
    await Order.updateOne({ _id: order.id }, { $set: { courier: "leopards", trackingNumber: "LP555" }, $push: { notes: { text: "SECRET NOTE", at: new Date(), by: { type: "seller" } } } });
    const token = await tokenFor(order.id);

    const res = await callRoute(trackRoute, makeRequest(`/api/track/${token}`, { headers: { "x-forwarded-for": newIp() } }), { token });
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d).toMatchObject({ orderNumber: order.orderNumber, status: "shipped", statusTitle: "On the way", phoneMasked: "0300 •••• 321", customerFirstName: "Sana", verified: false });
    expect(d.courier).toMatchObject({ name: "Leopards Courier", trackingNumber: "LP555" });
    expect(d.address).toMatchObject({ city: "Lahore", area: "Gulberg", line: "Hous••••" });
    expect(d.returns).toMatchObject({ canRequest: false });
    expect(d.steps.map((s: { key: string; state: string }) => `${s.key}:${s.state}`)).toEqual(["pending:done", "confirmed:done", "shipped:done", "delivered:current"]);

    const raw = JSON.stringify(res.body);
    for (const bad of ["SECRET NOTE", "7654321", "+92300", "House 5", "sellerId", "customerId", "auditLog", "publicToken", sellerId.toString(), order.customer.id]) {
      expect(raw).not.toContain(bad);
    }
    expect(res.headers.get("x-robots-tag")).toBe("noindex");

    const missing = await callRoute(trackRoute, makeRequest("/api/track/not-a-real-token-123"), { token: "not-a-real-token-123" });
    expect(missing.status).toBe(404);
    const junk = await callRoute(trackRoute, makeRequest("/api/track/$where"), { token: "$where" });
    expect(junk.status).toBe(404);
  });

  it("OTP gate: no cookie → 401, wrong code → 400, right code → the request goes through with photos", async () => {
    const { sellerId } = await setupSeller();
    const { order } = await placeOrder(sellerId);
    const token = await tokenFor(order.id);
    const body = { items: [{ orderItemId: order.items[0].id, quantity: 1 }], reason: "damaged", resolution: "refund", refundAccount: { method: "jazzcash", accountTitle: "Sana", accountNumber: "03001234567" } };

    const anon = await callRoute(submitRoute, makeRequest(`/api/track/${token}/returns`, { body, headers: { "x-forwarded-for": newIp() } }), { token });
    expect(anon.status).toBe(401);
    expect(anon.body.code).toBe("OTP_REQUIRED");

    const ip = newIp();
    const sent = await callRoute(otpRoute, makeRequest(`/api/track/${token}/otp`, { method: "POST", headers: { "x-forwarded-for": ip } }), { token });
    expect(sent.body.data.sentTo).toMatch(/^0300 •••• \d{3}$/);
    expect(smsOutbox().at(-1)?.text).toContain(sent.body.data.devCode);
    const wrong = await callRoute(verifyRoute, makeRequest(`/api/track/${token}/verify`, { body: { code: sent.body.data.devCode === "000000" ? "111111" : "000000" }, headers: { "x-forwarded-for": ip } }), { token });
    expect(wrong.status).toBe(400);
    expect(wrong.body.code).toBe("OTP_INVALID");

    const cookie = await verifiedCookie(token);
    // The cookie is bound to this order: it doesn't open another order's page.
    const other = await placeOrder(sellerId);
    const otherToken = await tokenFor(other.order.id);
    const cross = await callRoute(submitRoute, makeRequest(`/api/track/${otherToken}/returns`, { body: { ...body, items: [{ orderItemId: other.order.items[0].id, quantity: 1 }] }, cookie, headers: { "x-forwarded-for": newIp() } }), { token: otherToken });
    expect(cross.status).toBe(401);

    const form = new FormData();
    form.append("data", JSON.stringify(body));
    form.append("photos", pngFile("a.png"));
    form.append("photos", pngFile("b.png"));
    const ok = await callRoute(submitRoute, makeRequest(`/api/track/${token}/returns`, { formData: form, cookie, headers: { "x-forwarded-for": newIp() } }), { token });
    expect(ok.status).toBe(201);
    expect(ok.body.data).toMatchObject({ status: "requested", statusLabel: "Waiting for the seller" });

    const view = await callRoute(trackRoute, makeRequest(`/api/track/${token}`, { cookie, headers: { "x-forwarded-for": newIp() } }), { token });
    expect(view.body.data.verified).toBe(true);
    expect(view.body.data.requests).toHaveLength(1);
    expect(view.body.data.items[0].returnableQuantity).toBe(1);
  });

  it("rate-limits OTP sends per order", async () => {
    const { sellerId } = await setupSeller();
    const { order } = await placeOrder(sellerId);
    const token = await tokenFor(order.id);
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      // fresh IPs: only the per-order (and per-phone) limits apply
      const r = await callRoute(otpRoute, makeRequest(`/api/track/${token}/otp`, { method: "POST", headers: { "x-forwarded-for": newIp() } }), { token });
      statuses.push(r.status);
    }
    expect(statuses.slice(0, 3)).toEqual([200, 200, 200]);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("seller returns API", () => {
  it("policy, list, detail, approve and refund through the routes; another seller gets 404", async () => {
    const owner = await setupSeller();
    const intruder = await setupSeller();
    const put = await callRoute(policyPut, makeRequest("/api/return-policy", { method: "PUT", body: { windowDays: 10, requirePhotoProof: false }, cookie: owner.cookie }));
    expect(put.status).toBe(200);
    expect((await callRoute(policyGet, makeRequest("/api/return-policy", { cookie: owner.cookie }))).body.data.windowDays).toBe(10);
    expect((await callRoute(policyGet, makeRequest("/api/return-policy", { cookie: intruder.cookie }))).body.data.windowDays).toBe(7);
    const bad = await callRoute(policyPut, makeRequest("/api/return-policy", { method: "PUT", body: { windowDays: -1 }, cookie: owner.cookie }));
    expect(bad.status).toBe(400);

    const { order } = await placeOrder(owner.sellerId, { paymentMethod: "jazzcash" });
    const token = await tokenFor(order.id);
    const cookie = await verifiedCookie(token);
    const created = await callRoute(
      submitRoute,
      makeRequest(`/api/track/${token}/returns`, { body: { items: [{ orderItemId: order.items[1].id, quantity: 1 }], reason: "wrong_item", resolution: "refund" }, cookie, headers: { "x-forwarded-for": newIp() } }),
      { token }
    );
    expect(created.status).toBe(201);
    const id = created.body.data.id;

    const list = await callRoute(listRoute, makeRequest("/api/returns", { cookie: owner.cookie, searchParams: { tab: "needs_review" } }));
    expect(list.body.data.items.map((r: { id: string }) => r.id)).toEqual([id]);
    expect(list.body.data.counts.needs_review).toBe(1);
    expect((await callRoute(listRoute, makeRequest("/api/returns", { cookie: intruder.cookie }))).body.data.total).toBe(0);

    expect((await callRoute(returnRoute, makeRequest(`/api/returns/${id}`, { cookie: intruder.cookie }), { id })).status).toBe(404);
    const approve = await callRoute(approveRoute, makeRequest(`/api/returns/${id}/approve`, { body: { resolution: "refund", requiresReturn: false }, cookie: owner.cookie }), { id });
    expect(approve.status).toBe(200);
    expect(approve.body.data.refunds[0]).toMatchObject({ amount: 1500, status: "pending" });

    const refunds = await callRoute(refundsRoute, makeRequest("/api/refunds", { cookie: owner.cookie }));
    expect(refunds.body.data.items).toHaveLength(1);
    const refundId = refunds.body.data.items[0].id;
    const done = await callRoute(completeRoute, makeRequest(`/api/refunds/${refundId}/complete`, { body: { reference: "JC-1" }, cookie: owner.cookie }), { id: refundId });
    expect(done.status).toBe(200);
    expect((await callRoute(returnRoute, makeRequest(`/api/returns/${id}`, { cookie: owner.cookie }), { id })).body.data.status).toBe("completed");

    const panel = await callRoute(orderReturnsRoute, makeRequest(`/api/returns/order/${order.id}`, { cookie: owner.cookie }), { orderId: order.id });
    expect(panel.body.data).toMatchObject({ paid: 7500, refundable: 6000 });
    expect((await callRoute(orderReturnsRoute, makeRequest(`/api/returns/order/${order.id}`, { cookie: intruder.cookie }), { orderId: order.id })).status).toBe(404);
  });

  it("the order cancel route records a refund for a prepaid order", async () => {
    const { sellerId, cookie } = await setupSeller();
    const { order } = await placeOrder(sellerId, { paymentMethod: "easypaisa", upTo: "confirmed" });
    const res = await callRoute(cancelRoute, makeRequest(`/api/orders/${order.id}/cancel`, { body: { reason: "Out of stock" }, cookie }), { id: order.id });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("cancelled");
    expect(await Refund.findOne({ orderId: order.id }).lean()).toMatchObject({ amount: 7500, method: "easypaisa", source: "cancellation" });
  });
});
