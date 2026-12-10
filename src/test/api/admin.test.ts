/**
 * Admin console & billing (Phase 4B): impersonation from the UI flow, suspension, invites end to end,
 * plan history, invoices + cron, charges, deletion, finance and the activity log.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { Types } from "mongoose";
import { describe, expect, it } from "vitest";

import { GET as activityGet } from "@/app/(backend)/api/admin/activity/route";
import { GET as billingPreview, POST as billingRun } from "@/app/(backend)/api/admin/billing/route";
import { POST as chargeCancel } from "@/app/(backend)/api/admin/charges/[id]/cancel/route";
import { POST as chargePay } from "@/app/(backend)/api/admin/charges/[id]/pay/route";
import { POST as chargeWaive } from "@/app/(backend)/api/admin/charges/[id]/waive/route";
import { GET as chargesGet, POST as chargesPost } from "@/app/(backend)/api/admin/charges/route";
import { GET as financeExport } from "@/app/(backend)/api/admin/finance/export/route";
import { GET as financeGet } from "@/app/(backend)/api/admin/finance/route";
import { POST as impersonate } from "@/app/(backend)/api/admin/impersonate/route";
import { POST as stopImp } from "@/app/(backend)/api/admin/impersonate/stop/route";
import { POST as inviteResend } from "@/app/(backend)/api/admin/invites/[id]/resend/route";
import { POST as inviteRevoke } from "@/app/(backend)/api/admin/invites/[id]/revoke/route";
import { GET as invitesGet, POST as invitesPost } from "@/app/(backend)/api/admin/invites/route";
import { POST as invoicePay } from "@/app/(backend)/api/admin/invoices/[id]/pay/route";
import { GET as invoiceGet } from "@/app/(backend)/api/admin/invoices/[id]/route";
import { POST as invoiceVoid } from "@/app/(backend)/api/admin/invoices/[id]/void/route";
import { POST as invoicesPost } from "@/app/(backend)/api/admin/invoices/route";
import { GET as overviewGet } from "@/app/(backend)/api/admin/overview/route";
import { GET as sellerBill } from "@/app/(backend)/api/admin/sellers/[id]/bill/route";
import { POST as sellerDelete } from "@/app/(backend)/api/admin/sellers/[id]/delete/route";
import { POST as sellerMessage } from "@/app/(backend)/api/admin/sellers/[id]/message/route";
import { POST as sellerNote } from "@/app/(backend)/api/admin/sellers/[id]/notes/route";
import { DELETE as planCancel, GET as planGet, PUT as planPut } from "@/app/(backend)/api/admin/sellers/[id]/plan/route";
import { POST as sellerReactivate } from "@/app/(backend)/api/admin/sellers/[id]/reactivate/route";
import { POST as sellerResetOnboarding } from "@/app/(backend)/api/admin/sellers/[id]/reset-onboarding/route";
import { GET as sellerGet } from "@/app/(backend)/api/admin/sellers/[id]/route";
import { POST as sellerSuspend } from "@/app/(backend)/api/admin/sellers/[id]/suspend/route";
import { GET as sellersGet } from "@/app/(backend)/api/admin/sellers/route";
import { GET as sellersSearch } from "@/app/(backend)/api/admin/sellers/search/route";
import { POST as login } from "@/app/(backend)/api/auth/login/route";
import { POST as requestOtp } from "@/app/(backend)/api/auth/otp/request/route";
import { POST as verifyOtp } from "@/app/(backend)/api/auth/otp/verify/route";
import { GET as sellerBillingGet } from "@/app/(backend)/api/billing/route";
import { GET as cronMonthly } from "@/app/(backend)/api/cron/billing/monthly/route";
import { GET as me } from "@/app/(backend)/api/me/route";
import type { OrderStatus } from "@/constants/orders";
import { verifySession } from "@/lib/auth";
import { encrypt, hashPhone } from "@/lib/crypto";
import { clearSmsOutbox, smsOutbox } from "@/lib/sms";
import AdminAuditLog from "@/models/AdminAuditLog";
import Charge from "@/models/Charge";
import { Customer } from "@/models/Customer";
import Invite from "@/models/Invite";
import Invoice from "@/models/Invoice";
import { Notification } from "@/models/Notification";
import LedgerEntry from "@/models/LedgerEntry";
import { Order } from "@/models/Order";
import PricingPlan from "@/models/PricingPlan";
import { Shipment } from "@/models/Shipment";
import User from "@/models/User";
import { emailOutbox } from "@/lib/email";
import { activateDuePlans, generateRecurringCharges, getFinance, markOverdueInvoices, runMonthlyBilling } from "@/services/billing";
import { callRoute, createTestAdmin, createTestSeller, makeRequest, TEST_PASSWORD, type TestUser } from "@/test/helpers";

const pk = (s: string) => new Date(`${s.replace(" ", "T")}:00+05:00`);
let seq = 0;
const ip = () => ({ "x-forwarded-for": `10.44.0.${++seq % 250}` });

async function rawOrder(
  sellerId: Types.ObjectId,
  o: { total: number; status?: OrderStatus; createdAt?: Date; deliveredAt?: Date | null; amountRefunded?: number; agent?: boolean; customerId?: Types.ObjectId }
) {
  seq++;
  const doc = await Order.create({
    sellerId,
    orderNumber: `KRB-${5000 + seq}`,
    customerId: o.customerId ?? new Types.ObjectId(),
    customerSnapshot: { name: "Sana Malik", phone: "+923001112223" },
    items: [{ productId: new Types.ObjectId(), name: "Lawn suit", unitPrice: o.total, quantity: 1, lineTotal: o.total }],
    subtotal: o.total,
    total: o.total,
    amountRefunded: o.amountRefunded ?? 0,
    status: o.status ?? "delivered",
    deliveredAt: o.deliveredAt === undefined ? (o.status ?? "delivered") === "delivered" ? o.createdAt ?? pk("2026-11-10 12:00") : null : o.deliveredAt,
    shippingAddress: { line1: "House 5, Street 2", city: "Lahore", phone: "+923001112223" },
    publicToken: `tok-${seq}-${Date.now()}`,
    createdBy: o.agent ? { type: "agent", id: null } : { type: "seller", id: sellerId },
  });
  if (o.createdAt) await Order.collection.updateOne({ _id: doc._id }, { $set: { createdAt: o.createdAt } });
  return doc;
}

async function rawShipment(sellerId: Types.ObjectId, orderId: Types.ObjectId, markup: number, bookedAt: Date, cancelled = false) {
  return Shipment.create({
    sellerId,
    orderId,
    isActive: !cancelled,
    destination: { line1: "House 5, Street 2", city: "Lahore", phone: "+923001112223", name: "Sana" },
    declaredWeightGrams: 500,
    shippingCharge: 250 + markup,
    courierCost: 250,
    fees: { base: 200, cod: 30, fuel: 20, remote: 0, fragile: 0, gst: 0, markup },
    bookedAt,
    cancelledAt: cancelled ? bookedAt : null,
  });
}

async function customPlan(sellerId: Types.ObjectId, over: Record<string, unknown> = {}) {
  return PricingPlan.create({
    sellerId,
    planType: "custom",
    commissionPercent: 2,
    monthlyFee: 2000,
    aiFeePerOrder: 5,
    shippingMarkupPercent: 10,
    freeOrdersPerMonth: 1,
    isActive: true,
    validFrom: pk("2026-01-01 00:00"),
    version: 1,
    ...over,
  });
}

const get = (h: Parameters<typeof callRoute>[0], url: string, cookie: string, params: Record<string, string> = {}) => callRoute(h, makeRequest(url, { cookie, headers: ip() }), params);
const post = (h: Parameters<typeof callRoute>[0], url: string, cookie: string, body: unknown = {}, params: Record<string, string> = {}, method = "POST") =>
  callRoute(h, makeRequest(url, { method, cookie, body, headers: ip() }), params);

/** A seller with a November full of activity (see expectations in the billing test). */
async function novemberSeller(admin: TestUser) {
  const seller = await createTestSeller({ businessName: `Noor Lawn ${++seq}` });
  const id = seller.user._id;
  await customPlan(id);
  await rawOrder(id, { total: 1000, deliveredAt: pk("2026-11-01 09:00") }); // free (first delivered)
  await rawOrder(id, { total: 5000, deliveredAt: pk("2026-11-05 09:00"), amountRefunded: 1000 }); // base 4000
  await rawOrder(id, { total: 6000, deliveredAt: pk("2026-11-30 23:30") }); // still November in Pakistan
  await rawOrder(id, { total: 9000, deliveredAt: pk("2026-12-01 00:30") }); // December — excluded
  await rawOrder(id, { total: 7000, status: "returned", deliveredAt: pk("2026-11-07 09:00") }); // excluded
  await rawOrder(id, { total: 7000, status: "cancelled", createdAt: pk("2026-11-08 09:00"), agent: true }); // excluded everywhere
  await rawOrder(id, { total: 2000, status: "shipped", createdAt: pk("2026-11-12 09:00"), agent: true }); // AI fee
  const ai2 = await rawOrder(id, { total: 3000, status: "confirmed", createdAt: pk("2026-11-28 09:00"), agent: true }); // AI fee
  await rawShipment(id, ai2._id, 25, pk("2026-11-28 12:00"));
  await rawShipment(id, new Types.ObjectId(), 40, pk("2026-11-03 12:00"));
  await rawShipment(id, new Types.ObjectId(), 99, pk("2026-11-04 12:00"), true); // cancelled booking — no margin
  await rawShipment(id, new Types.ObjectId(), 77, pk("2026-12-01 00:10")); // December
  await Charge.create({ sellerId: id, amount: 1500, description: "Product photoshoot", dueDate: pk("2026-11-20 23:59"), createdBy: admin.user._id });
  return seller;
}

describe("admin: impersonation from the UI flow", () => {
  it("switch in → seller dashboard as that seller → back to the seller's admin page; both logged", async () => {
    const admin = await createTestAdmin({ fullName: "Founder" });
    const seller = await createTestSeller({ businessName: "Zara Crafts" });
    const sid = seller.user._id.toString();

    const started = await post(impersonate, "/api/admin/impersonate", admin.cookie, { sellerId: sid });
    expect(started.status).toBe(200);
    expect(started.body.data.redirectTo).toBe("/dashboard");
    const imp = started.sessionCookie!;
    const meRes = await get(me, "/api/me", imp);
    expect(meRes.body.data).toMatchObject({ user: { id: sid, businessName: "Zara Crafts" }, impersonating: { adminName: "Founder" } });
    // Admin APIs keep working while viewing a seller (the quick switcher is available everywhere).
    expect((await get(sellersSearch, "/api/admin/sellers/search?q=zara", imp)).body.data.items[0].id).toBe(sid);

    const stopped = await post(stopImp, "/api/admin/impersonate/stop", imp);
    expect(stopped.body.data.redirectTo).toBe(`/admin/sellers/${sid}`);
    expect(await verifySession(stopped.sessionCookie!.split("=")[1])).toMatchObject({ userId: admin.user._id.toString(), impersonatorId: null });

    const logs = await AdminAuditLog.find({ adminId: admin.user._id }).sort({ at: 1 }).lean();
    expect(logs.map((l) => l.action)).toEqual(["impersonation.start", "impersonation.stop"]);
    // Recently opened sellers come first in the empty quick switcher.
    const recent = await get(sellersSearch, "/api/admin/sellers/search", admin.cookie);
    expect(recent.body.data).toMatchObject({ recent: true });
    expect(recent.body.data.items[0].id).toBe(sid);
  });

  it("an admin can't be impersonated; a suspended seller can't be switched into", async () => {
    const admin = await createTestAdmin();
    const other = await createTestAdmin();
    expect((await post(impersonate, "/api/admin/impersonate", admin.cookie, { sellerId: other.user._id.toString() })).status).toBe(403);
    const seller = await createTestSeller();
    await post(sellerSuspend, "/x", admin.cookie, { reason: "Unpaid invoices" }, { id: seller.user._id.toString() });
    const res = await post(impersonate, "/api/admin/impersonate", admin.cookie, { sellerId: seller.user._id.toString() });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/suspended/);
  });

  it("every /api/admin route checks requireAdmin (except stopping an impersonation)", () => {
    const dir = path.resolve(__dirname, "../../app/(backend)/api/admin");
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name === "route.ts" ? [path.join(d, e.name)] : []));
    const files = walk(dir);
    expect(files.length).toBeGreaterThan(25);
    const missing = files.filter((f) => !f.endsWith(path.join("impersonate", "stop", "route.ts")) && !/requireAdmin\(req\)/.test(readFileSync(f, "utf8")));
    expect(missing).toEqual([]);
  });
});

describe("admin: suspend", () => {
  it("blocks login and every seller API with a clear message, until reactivated", async () => {
    const admin = await createTestAdmin();
    const seller = await createTestSeller();
    const params = { id: seller.user._id.toString() };
    expect((await post(sellerSuspend, "/x", admin.cookie, { reason: "Fraud check" }, params)).status).toBe(200);

    const loginRes = await callRoute(login, makeRequest("/api/auth/login", { body: { emailOrPhone: seller.user.email, password: TEST_PASSWORD }, headers: ip() }));
    expect(loginRes.status).toBe(401);
    expect(loginRes.body).toMatchObject({ code: "ACCOUNT_SUSPENDED" });
    expect(loginRes.body.message).toMatch(/suspended/i);

    const api = await get(sellerBillingGet, "/api/billing", seller.cookie);
    expect(api.status).toBe(401);
    expect(api.body.code).toBe("ACCOUNT_SUSPENDED");

    expect((await post(sellerSuspend, "/x", admin.cookie, { reason: "Again" }, params)).status).toBe(409);
    expect((await post(sellerReactivate, "/x", admin.cookie, {}, params)).status).toBe(200);
    expect((await get(sellerBillingGet, "/api/billing", seller.cookie)).status).toBe(200);
    const actions = (await AdminAuditLog.find({ targetSellerId: seller.user._id }).lean()).map((l) => l.action);
    expect(actions).toEqual(expect.arrayContaining(["seller.suspend", "seller.reactivate"]));
    const suspendLog = await AdminAuditLog.findOne({ action: "seller.suspend", targetSellerId: seller.user._id }).lean();
    expect(suspendLog!.details).toMatchObject({ before: { status: "active" }, after: { status: "suspended" }, reason: "Fraud check" });
  });
});

describe("admin: invites end to end", () => {
  async function signUp(link: string, phone: string) {
    const token = new URL(link).searchParams.get("invite")!;
    const asked = await callRoute(requestOtp, makeRequest("/api/auth/otp/request", { body: { phone, purpose: "signup" }, headers: ip() }));
    expect(asked.status).toBe(200);
    return callRoute(
      verifyOtp,
      makeRequest("/api/auth/otp/verify", { body: { purpose: "signup", phone, code: asked.body.data.devCode, fullName: "Hina Shah", businessName: "Hina Studio", inviteToken: token }, headers: ip() })
    );
  }

  it("free invite: sent by SMS, signs up through the link, lands on the Free plan", async () => {
    const admin = await createTestAdmin();
    clearSmsOutbox();
    const res = await post(invitesPost, "/api/admin/invites", admin.cookie, {
      businessName: "Hina Studio",
      fullName: "Hina Shah",
      phone: "0333 4445566",
      message: "Beta access, free for now.",
      plan: { planType: "free", commissionPercent: 0, monthlyFee: 0, aiFeePerOrder: 0, shippingMarkupPercent: 0, freeOrdersPerMonth: 0 },
    });
    expect(res.status).toBe(201);
    const { link, delivery, invite } = res.body.data;
    expect(link).toMatch(/\/auth\/register\?invite=/);
    expect(delivery.sms).toBe("sent");
    expect(smsOutbox().at(-1)).toMatchObject({ to: "+923334445566" });
    expect(smsOutbox().at(-1)!.text).toContain(link);
    expect(invite.whatsappUrl).toMatch(/^https:\/\/wa\.me\/923334445566\?text=/);

    // Duplicate open invite → 409
    const dup = await post(invitesPost, "/api/admin/invites", admin.cookie, { businessName: "Other", phone: "03334445566", plan: { planType: "free", commissionPercent: 0, monthlyFee: 0, aiFeePerOrder: 0, shippingMarkupPercent: 0, freeOrdersPerMonth: 0 } });
    expect(dup.status).toBe(409);

    const signed = await signUp(link, "03334445566");
    expect(signed.status).toBe(201);
    const user = await User.findOne({ phoneNumber: "+923334445566" }).lean();
    const plan = await PricingPlan.findOne({ sellerId: user!._id, isActive: true }).lean();
    expect(plan).toMatchObject({ planType: "free", commissionPercent: 0, monthlyFee: 0 });

    const list = await get(invitesGet, "/api/admin/invites?status=accepted", admin.cookie);
    expect(list.body.data.items[0]).toMatchObject({ businessName: "Hina Studio", status: "accepted", acceptedSeller: { id: user!._id.toString() }, link: null });
  });

  it("custom invite: plan terms + agreed / valid-until dates copied to the seller's plan; resend and revoke", async () => {
    const admin = await createTestAdmin();
    const res = await post(invitesPost, "/api/admin/invites", admin.cookie, {
      businessName: "Rang Textiles",
      email: "rang@example.com",
      phone: "0345 9998877",
      plan: { planType: "custom", commissionPercent: 2.5, monthlyFee: 2000, aiFeePerOrder: 5, shippingMarkupPercent: 10, freeOrdersPerMonth: 50, notes: "Early adopter deal" },
      agreedAt: "2026-12-01",
      validUntil: "2027-11-30",
      send: { sms: false, email: true },
    });
    expect(res.status).toBe(201);
    expect(res.body.data.delivery).toMatchObject({ sms: "skipped", email: "sent" });
    expect(emailOutbox().at(-1)).toMatchObject({ to: "rang@example.com" });
    const inviteId = res.body.data.invite.id;

    const resent = await post(inviteResend, "/x", admin.cookie, { send: { sms: true, email: false } }, { id: inviteId });
    expect(resent.status).toBe(200);
    expect(resent.body.data.link).toBe(res.body.data.link); // same link
    expect(resent.body.data.invite.sendCount).toBe(2);

    const signed = await signUp(res.body.data.link, "03459998877");
    expect(signed.status).toBe(201);
    const user = await User.findOne({ phoneNumber: "+923459998877" }).lean();
    const plan = await PricingPlan.findOne({ sellerId: user!._id, isActive: true }).lean();
    expect(plan).toMatchObject({ planType: "custom", commissionPercent: 2.5, monthlyFee: 2000, aiFeePerOrder: 5, shippingMarkupPercent: 10, freeOrdersPerMonth: 50, notes: "Early adopter deal", version: 1 });
    expect(plan!.agreedAt!.toISOString()).toBe(pk("2026-12-01 00:00").toISOString());
    expect(plan!.validUntil!.toISOString()).toBe(new Date(pk("2027-12-01 00:00").getTime() - 1000).toISOString());

    // Revoke: only open invites
    expect((await post(inviteRevoke, "/x", admin.cookie, {}, { id: inviteId })).status).toBe(409);
    const another = await post(invitesPost, "/api/admin/invites", admin.cookie, { businessName: "Later Co", email: "later@example.com", plan: { planType: "free", commissionPercent: 0, monthlyFee: 0, aiFeePerOrder: 0, shippingMarkupPercent: 0, freeOrdersPerMonth: 0 } });
    const revoked = await post(inviteRevoke, "/x", admin.cookie, {}, { id: another.body.data.invite.id });
    expect(revoked.status).toBe(200);
    expect((await Invite.findById(another.body.data.invite.id).lean())!.status).toBe("revoked");
    expect((await signUp(another.body.data.link, "03001231231")).status).toBe(410);

    const actions = (await AdminAuditLog.find({ adminId: admin.user._id }).lean()).map((l) => l.action);
    expect(actions).toEqual(expect.arrayContaining(["invite.create", "invite.resend", "invite.revoke", "invite.accept"]));
  });

  it("refuses to invite someone who already has an account; validates contact", async () => {
    const admin = await createTestAdmin();
    const seller = await createTestSeller();
    const plan = { planType: "free", commissionPercent: 0, monthlyFee: 0, aiFeePerOrder: 0, shippingMarkupPercent: 0, freeOrdersPerMonth: 0 };
    expect((await post(invitesPost, "/x", admin.cookie, { businessName: "Xyz Store", email: seller.user.email, plan })).status).toBe(409);
    const none = await post(invitesPost, "/x", admin.cookie, { businessName: "Xyz Store", plan });
    expect(none.status).toBe(400);
    expect(none.body.errors.phone).toBeTruthy();
  });
});

describe("admin: plans with history and effective dates", () => {
  it("default change starts next month; apply-now replaces immediately; history keeps every version", async () => {
    const admin = await createTestAdmin();
    const seller = await createTestSeller();
    const params = { id: seller.user._id.toString() };
    await customPlan(seller.user._id, { commissionPercent: 2, validFrom: pk("2026-06-01 00:00") });

    const terms = { planType: "custom", commissionPercent: 3, monthlyFee: 2500, aiFeePerOrder: 8, shippingMarkupPercent: 12, freeOrdersPerMonth: 20 };
    const scheduled = await post(planPut, "/x", admin.cookie, { ...terms, changeNote: "New deal from January" }, params, "PUT");
    expect(scheduled.status).toBe(200);
    expect(scheduled.body.data.current).toMatchObject({ commissionPercent: 2, version: 1 });
    expect(scheduled.body.data.upcoming).toMatchObject({ commissionPercent: 3, version: 2, scheduled: true });
    const startsAt = new Date(scheduled.body.data.upcoming.validFrom);
    expect(startsAt.toISOString()).toBe(pk("2027-01-01 00:00").toISOString());
    expect(new Date(scheduled.body.data.current.validUntil).toISOString()).toBe(startsAt.toISOString());

    // The cron (or any read after the date) makes it the active plan.
    expect(await activateDuePlans(new Date(startsAt.getTime() + 60_000))).toBe(1);
    const active = await PricingPlan.find({ sellerId: seller.user._id, isActive: true }).lean();
    expect(active).toHaveLength(1);
    expect(active[0]).toMatchObject({ version: 2, commissionPercent: 3 });

    // Apply now
    const now = await post(planPut, "/x", admin.cookie, { ...terms, planType: "free", applyNow: true, changeNote: "Back to free" }, params, "PUT");
    expect(now.body.data.current).toMatchObject({ planType: "free", version: 3 });
    expect(now.body.data.history.map((h: { version: number }) => h.version)).toEqual([3, 2, 1]);

    // Withdraw a scheduled change
    await post(planPut, "/x", admin.cookie, terms, params, "PUT");
    const withdrawn = await callRoute(planCancel, makeRequest("/x", { method: "DELETE", cookie: admin.cookie }), params);
    expect(withdrawn.body.data.upcoming).toBeNull();
    expect((await get(planGet, "/x", admin.cookie, params)).body.data.current.validUntil).toBeNull();

    const logs = await AdminAuditLog.find({ targetSellerId: seller.user._id }).sort({ at: 1 }).lean();
    expect(logs.map((l) => l.action)).toEqual(["plan.schedule", "plan.update", "plan.schedule", "plan.cancel_scheduled"]);
    expect(logs[0].details).toMatchObject({ before: { commissionPercent: 2 }, after: { commissionPercent: 3 }, applyNow: false });
  });
});

describe("billing: a seeded month end to end", () => {
  it("preview applies every rule (free orders, refunds, cancelled/returned excluded, AI fee, markup hidden, charges, PK month)", async () => {
    const admin = await createTestAdmin();
    const seller = await novemberSeller(admin);
    const res = await get(sellerBill, "/x?month=2026-11", admin.cookie, { id: seller.user._id.toString() });
    expect(res.status).toBe(200);
    const bill = res.body.data;
    // Delivered in Nov (PKT): 1000 (free), 5000-1000, 6000 → base 10,000 × 2% = 200
    expect(bill.usage).toMatchObject({ deliveredOrders: 3, freeOrders: 1, commissionBase: 10000, aiOrders: 2, shipments: 2, shippingMargin: 65 });
    expect(bill.lines.map((l: { type: string; amount: number }) => [l.type, l.amount])).toEqual([
      ["monthly_fee", 2000],
      ["commission", 200],
      ["ai_fee", 10],
      ["charge", 1500],
    ]);
    expect(bill.total).toBe(3710);
    expect(bill.revenue.total).toBe(3775);
  });

  it("monthly cron issues numbered invoices once, links charges, marks overdue; payments, void and ledger", async () => {
    const admin = await createTestAdmin();
    const a = await novemberSeller(admin);
    const b = await novemberSeller(admin);
    const freeSeller = await createTestSeller();
    await rawOrder(freeSeller.user._id, { total: 4000, deliveredAt: pk("2026-11-03 10:00") });

    const firstOfDec = pk("2026-12-01 06:00");
    const run1 = await runMonthlyBilling({ now: firstOfDec });
    const run2 = await runMonthlyBilling({ now: firstOfDec });
    expect(run1.invoices!.issued.length).toBeGreaterThanOrEqual(2);
    expect(run2.invoices!.issued).toEqual([]);
    const invoices = await Invoice.find({ sellerId: { $in: [a.user._id, b.user._id, freeSeller.user._id] } }).sort({ invoiceNumber: 1 }).lean();
    expect(invoices).toHaveLength(2); // the free seller has nothing to pay
    for (const inv of invoices) {
      expect(inv.invoiceNumber).toMatch(/^INV-2026-\d{4}$/);
      expect(inv).toMatchObject({ periodKey: "2026-11", total: 3710, status: "issued" });
      expect(inv.usage).toMatchObject({ shippingMargin: 65 });
    }
    const nums = (await Invoice.find({}).lean()).map((i) => Number(i.invoiceNumber.slice(-4))).sort((x, y) => x - y);
    expect(nums).toEqual(nums.map((_, i) => nums[0] + i)); // consecutive, no gaps
    // The seller is told in the bell, once, with a link to Plan & billing.
    const told = await Notification.find({ sellerId: a.user._id, type: "invoice" }).lean();
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ link: "/dashboard/settings?tab=billing", title: "Karobar invoice for November 2026: Rs 3,710" });
    const charge = await Charge.findOne({ sellerId: a.user._id }).lean();
    expect(charge!.invoiceId!.toString()).toBe(invoices.find((i) => i.sellerId.equals(a.user._id))!._id.toString());

    // Not on another day: the cron only issues on the 1st (unless a month is given).
    expect((await runMonthlyBilling({ now: pk("2026-12-05 06:00") })).invoices).toBeNull();
    // Admin can't issue twice either.
    expect((await post(invoicesPost, "/x", admin.cookie, { sellerId: a.user._id.toString(), periodKey: "2026-11" })).status).toBe(409);
    // An unfinished month can't be billed.
    expect((await post(invoicesPost, "/x", admin.cookie, { sellerId: a.user._id.toString(), periodKey: "2026-12" })).status).toBe(400);

    // Overdue after the due date
    const invA = invoices.find((i) => i.sellerId.equals(a.user._id))!;
    expect(await markOverdueInvoices(new Date(invA.dueAt!.getTime() + 1000))).toBeGreaterThanOrEqual(2);
    expect((await Invoice.findById(invA._id).lean())!.status).toBe("overdue");
    expect(await Notification.countDocuments({ sellerId: a.user._id, type: "invoice", title: /overdue/ })).toBe(1);
    await markOverdueInvoices(new Date(invA.dueAt!.getTime() + 2000));
    expect(await Notification.countDocuments({ sellerId: a.user._id, type: "invoice", title: /overdue/ })).toBe(1);

    // Part payment, then the rest deducted from the COD payout (ledger entry)
    const p1 = await post(invoicePay, "/x", admin.cookie, { amount: 1000, method: "jazzcash", reference: "JC-123", paidAt: "2026-12-08" }, { id: invA._id.toString() });
    expect(p1.body.data).toMatchObject({ status: "partially_paid", amountPaid: 1000, balance: 2710 });
    expect((await post(invoicePay, "/x", admin.cookie, { amount: 9999, method: "cash" }, { id: invA._id.toString() })).status).toBe(400);
    const p2 = await post(invoicePay, "/x", admin.cookie, { amount: 2710, method: "payout_deduction" }, { id: invA._id.toString() });
    expect(p2.body.data).toMatchObject({ status: "paid", balance: 0 });
    expect((await Charge.findById(charge!._id).lean())!.status).toBe("paid");
    const fee = await LedgerEntry.findOne({ sellerId: a.user._id, type: "platform_fee" }).lean();
    expect(fee).toMatchObject({ amount: 2710, direction: "debit", status: "settled" });

    // Void B's invoice: its charge returns to pending; re-issue gets a new number
    const invB = invoices.find((i) => i.sellerId.equals(b.user._id))!;
    expect((await post(invoiceVoid, "/x", admin.cookie, { reason: "Wrong month" }, { id: invB._id.toString() })).body.data.status).toBe("void");
    expect((await Charge.findOne({ sellerId: b.user._id }).lean())!.invoiceId).toBeNull();
    const reissued = await post(invoicesPost, "/x", admin.cookie, { sellerId: b.user._id.toString(), periodKey: "2026-11" });
    expect(reissued.status).toBe(201);
    expect(reissued.body.data.invoiceNumber).not.toBe(invB.invoiceNumber);
    expect((await post(invoiceVoid, "/x", admin.cookie, { reason: "Paid ones can't be voided" }, { id: invA._id.toString() })).status).toBe(409);

    // Invoice detail for the admin includes usage; the seller's view never shows the margin or markup.
    const detail = await get(invoiceGet, "/x", admin.cookie, { id: invA._id.toString() });
    expect(detail.body.data.usage.shippingMargin).toBe(65);
    const sellerView = await get(sellerBillingGet, "/api/billing", a.cookie);
    expect(sellerView.status).toBe(200);
    expect(sellerView.body.data.invoices[0]).toMatchObject({ invoiceNumber: invA.invoiceNumber, status: "paid" });
    expect(JSON.stringify(sellerView.body.data)).not.toMatch(/shippingMargin|markup|usage|planSnapshot/i);

    const actions = (await AdminAuditLog.find({ adminId: admin.user._id }).lean()).map((l) => l.action);
    expect(actions).toEqual(expect.arrayContaining(["invoice.payment", "invoice.void", "invoice.issue"]));
  });

  it("admin billing run for a month + preview; cron route needs the secret", async () => {
    const admin = await createTestAdmin();
    const s = await novemberSeller(admin);
    const preview = await get(billingPreview, "/x?month=2026-11", admin.cookie);
    expect(preview.body.data.rows.find((r: { sellerId: string }) => r.sellerId === s.user._id.toString())).toMatchObject({ total: 3710, invoice: null });
    const run = await post(billingRun, "/x", admin.cookie, { periodKey: "2026-11" });
    expect(run.status).toBe(200);
    expect(await Invoice.countDocuments({ sellerId: s.user._id })).toBe(1);
    expect(await AdminAuditLog.exists({ adminId: admin.user._id, action: "billing.run" })).toBeTruthy();

    process.env.CRON_SECRET = "cron-secret-test";
    expect((await callRoute(cronMonthly, makeRequest("/api/cron/billing/monthly"))).status).toBe(401);
    const ok = await callRoute(cronMonthly, makeRequest("/api/cron/billing/monthly", { headers: { authorization: "Bearer cron-secret-test" } }));
    expect(ok.status).toBe(200);
    expect(ok.body.data).toHaveProperty("overdueMarked");

    // ?month= catches up on a missed month; an open month or a bad value is refused.
    const auth = { authorization: "Bearer cron-secret-test" };
    const catchUp = await callRoute(cronMonthly, makeRequest("/api/cron/billing/monthly?month=2026-11", { headers: auth }));
    expect(catchUp.status).toBe(200);
    expect(catchUp.body.data.invoices).toMatchObject({ periodKey: "2026-11", issued: [] });
    expect((await callRoute(cronMonthly, makeRequest("/api/cron/billing/monthly?month=2099-01", { headers: auth }))).status).toBe(400);
    expect((await callRoute(cronMonthly, makeRequest("/api/cron/billing/monthly?month=nov", { headers: auth }))).status).toBe(400);
  });
});

describe("charges", () => {
  it("one-off: add, mark paid, waive, cancel — each audited with before/after", async () => {
    const admin = await createTestAdmin();
    const seller = await createTestSeller();
    const sid = seller.user._id.toString();
    const mk = (description: string) => post(chargesPost, "/x", admin.cookie, { sellerId: sid, description, amount: 2500, dueDate: "2026-12-20" });
    const c1 = await mk("Store setup");
    expect(c1.status).toBe(201);
    expect(c1.body.data).toMatchObject({ amount: 2500, status: "pending", frequency: "one_off" });
    const c2 = await mk("Logo design");
    const c3 = await mk("Mistake");

    const paid = await post(chargePay, "/x", admin.cookie, { method: "easypaisa", reference: "EP-777", paidAt: "2026-12-09" }, { id: c1.body.data.id });
    expect(paid.body.data).toMatchObject({ status: "paid", method: "easypaisa", reference: "EP-777" });
    expect((await post(chargePay, "/x", admin.cookie, { method: "cash" }, { id: c1.body.data.id })).status).toBe(409);
    expect((await post(chargeWaive, "/x", admin.cookie, { reason: "Goodwill" }, { id: c2.body.data.id })).body.data).toMatchObject({ status: "waived", waivedReason: "Goodwill" });
    expect((await post(chargeCancel, "/x", admin.cookie, {}, { id: c3.body.data.id })).body.data.status).toBe("cancelled");

    const list = await get(chargesGet, `/x?status=all&sellerId=${sid}`, admin.cookie);
    expect(list.body.data.items).toHaveLength(3);
    const logs = await AdminAuditLog.find({ targetSellerId: seller.user._id }).sort({ at: 1 }).lean();
    expect(logs.map((l) => l.action)).toEqual(["charge.create", "charge.create", "charge.create", "charge.paid", "charge.waive", "charge.cancel"]);
    expect(logs[3].details).toMatchObject({ before: { status: "pending" }, after: { status: "paid", method: "easypaisa" } });
  });

  it("monthly: the cron adds one copy per month (idempotent) until stopped", async () => {
    const admin = await createTestAdmin();
    const seller = await createTestSeller();
    const created = await post(chargesPost, "/x", admin.cookie, { sellerId: seller.user._id.toString(), description: "Dedicated support", amount: 1000, dueDate: "2026-11-15", frequency: "monthly" });
    expect(created.body.data).toMatchObject({ frequency: "monthly", repeating: true, periodLabel: "Nov 2026" });
    const dec = pk("2026-12-02 09:00");
    await generateRecurringCharges(dec);
    await generateRecurringCharges(dec);
    const copies = await Charge.find({ parentChargeId: created.body.data.id }).lean();
    expect(copies).toHaveLength(1);
    expect(copies[0]).toMatchObject({ periodKey: "2026-12", amount: 1000, status: "pending" });
    expect(copies[0].dueDate!.toISOString()).toBe(pk("2026-12-15 12:00").toISOString());

    // Cancelling a monthly charge stops the series.
    await post(chargeCancel, "/x", admin.cookie, {}, { id: copies[0]._id.toString() });
    await generateRecurringCharges(pk("2027-01-03 09:00"));
    expect(await Charge.countDocuments({ parentChargeId: created.body.data.id })).toBe(1);
  });
});

describe("account deletion", () => {
  it("anonymises the seller and their customers, keeps ledger and invoices; needs the typed business name", async () => {
    const admin = await createTestAdmin();
    const seller = await createTestSeller({ businessName: "Sana Fabrics" });
    const sid = seller.user._id;
    await User.updateOne({ _id: sid }, { $set: { deletionRequestedAt: new Date(), isActive: false, "businessProfile.address": "Shop 4, Anarkali" } });
    const customer = await Customer.create({ sellerId: sid, name: "Bilal Ahmed", phone: encrypt("+923211234567"), phoneHash: hashPhone("+923211234567"), email: "bilal@example.com", addresses: [{ line1: "House 9", city: "Lahore" }] });
    const order = await rawOrder(sid, { total: 4000, deliveredAt: pk("2026-11-03 10:00"), customerId: customer._id });
    await LedgerEntry.create({ sellerId: sid, type: "cod_received", direction: "credit", amount: 4000, orderId: order._id, createdBy: { type: "system" } });
    await customPlan(sid);
    await runMonthlyBilling({ now: pk("2026-12-01 06:00") });
    const invoicesBefore = await Invoice.countDocuments({ sellerId: sid });
    expect(invoicesBefore).toBe(1);

    const wrong = await post(sellerDelete, "/x", admin.cookie, { confirmBusinessName: "Sana" }, { id: sid.toString() });
    expect(wrong.status).toBe(400);
    const res = await post(sellerDelete, "/x", admin.cookie, { confirmBusinessName: "sana fabrics" }, { id: sid.toString() });
    expect(res.status).toBe(200);

    const u = await User.findById(sid).lean();
    expect(u).toMatchObject({ fullName: "Deleted seller", isActive: false });
    expect(u!.email).toBeUndefined();
    expect(u!.phoneNumber).not.toContain("92300");
    expect(u!.businessProfile.address).toBe("");
    expect(u!.deletedAt).toBeTruthy();
    const c = await Customer.findById(customer._id).lean();
    expect(c).toMatchObject({ name: "Deleted customer", phone: null, phoneHash: null, email: null, addresses: [] });
    const o = await Order.findById(order._id).lean();
    expect(o!.customerSnapshot).toMatchObject({ name: "Deleted customer", phone: null });
    expect(o!.shippingAddress.line1).toBe("Removed");
    expect(o!.total).toBe(4000);
    expect(await LedgerEntry.countDocuments({ sellerId: sid })).toBe(1);
    expect(await Invoice.countDocuments({ sellerId: sid })).toBe(invoicesBefore);
    expect((await AdminAuditLog.findOne({ action: "seller.delete", targetSellerId: sid }).lean())!.details).toMatchObject({ customers: 1 });
    expect((await post(sellerDelete, "/x", admin.cookie, { confirmBusinessName: "x" }, { id: sid.toString() })).status).toBe(409);
  });
});

describe("sellers list, detail, overview, finance and activity", () => {
  it("lists sellers with stats and filters; detail; notes, messages and onboarding reset are logged", async () => {
    const admin = await createTestAdmin();
    const s = await novemberSeller(admin);
    const sid = s.user._id.toString();
    await User.updateOne({ _id: s.user._id }, { $set: { "businessProfile.city": "Multan" } });
    await rawOrder(s.user._id, { total: 2500, status: "confirmed", createdAt: new Date(Date.now() - 2 * 86_400_000) });

    const list = await get(sellersGet, "/x?search=multan&plan=custom", admin.cookie);
    expect(list.body.data.items.map((i: { id: string }) => i.id)).toEqual([sid]);
    expect(list.body.data.items[0]).toMatchObject({ planType: "custom", city: "Multan", orders30d: expect.any(Number), status: "active" });
    expect((await get(sellersGet, "/x?search=multan&plan=free", admin.cookie)).body.data.items).toHaveLength(0);
    const byPhone = await get(sellersGet, `/x?search=${encodeURIComponent("0" + s.user.phoneNumber.slice(3))}`, admin.cookie);
    expect(byPhone.body.data.items[0].id).toBe(sid);

    expect((await post(sellerNote, "/x", admin.cookie, { text: "Wants a WhatsApp catalog" }, { id: sid })).status).toBe(201);
    clearSmsOutbox();
    expect((await post(sellerMessage, "/x", admin.cookie, { text: "Your invoice is ready", sms: true }, { id: sid })).body.data.delivery.sms).toBe("sent");
    expect(smsOutbox().at(-1)!.to).toBe(s.user.phoneNumber);
    expect((await post(sellerResetOnboarding, "/x", admin.cookie, {}, { id: sid })).status).toBe(200);

    const detail = await get(sellerGet, "/x", admin.cookie, { id: sid });
    expect(detail.status).toBe(200);
    expect(detail.body.data.notes[0].text).toBe("Wants a WhatsApp catalog");
    expect(detail.body.data.seller.onboarding.completed).toBe(false);
    expect(detail.body.data.plans.current).toMatchObject({ planType: "custom", shippingMarkupPercent: 10 });
    expect(detail.body.data.balance.outstanding).toBe(1500); // the pending charge
    expect(detail.body.data.activity.map((a: { action: string }) => a.action)).toEqual(expect.arrayContaining(["seller.message", "seller.onboarding_reset"]));

    const overview = await get(overviewGet, "/x", admin.cookie);
    expect(overview.status).toBe(200);
    expect(overview.body.data.sellers.total).toBeGreaterThan(0);
    expect(overview.body.data.trend).toHaveLength(6);
    expect(overview.body.data.attention.some((a: { sellerId: string; kind: string }) => a.sellerId === sid && a.kind === "overdue")).toBe(true);

    const activity = await get(activityGet, `/x?sellerId=${sid}&action=account`, admin.cookie);
    expect(activity.body.data.items.map((i: { action: string }) => i.action)).toEqual(expect.arrayContaining(["seller.note", "seller.message", "seller.onboarding_reset"]));
    expect(activity.body.data.items.every((i: { label: string }) => i.label.length > 0)).toBe(true);
  });

  it("finance aggregates by seller and stream, collected and outstanding, CSV", async () => {
    const admin = await createTestAdmin();
    const s = await novemberSeller(admin);
    await runMonthlyBilling({ now: pk("2026-12-01 06:00"), periodKey: "2026-11" });
    const inv = await Invoice.findOne({ sellerId: s.user._id }).lean();
    await post(invoicePay, "/x", admin.cookie, { amount: 1000, method: "bank_transfer", paidAt: "2026-11-30" }, { id: inv!._id.toString() });

    const fin = await getFinance("2026-11");
    const row = fin.rows.find((r) => r.sellerId === s.user._id.toString())!;
    expect(row).toMatchObject({ commission: 200, monthlyFee: 2000, aiFee: 10, shippingMargin: 65, charges: 1500, total: 3775, billed: 3710, collected: 1000, outstanding: 2710 });
    expect(fin.totals.total).toBe(fin.rows.reduce((a, r) => a + r.total, 0));

    const api = await get(financeGet, "/x?month=2026-11", admin.cookie);
    expect(api.body.data.trend).toHaveLength(6);
    const csv = await callRoute(financeExport, makeRequest("/x?month=2026-11", { cookie: admin.cookie }));
    expect(csv.headers.get("content-type")).toContain("text/csv");
    expect(String(csv.body).split("\n")[0]).toBe("Business,Owner,Plan,Commission,Monthly fee,AI fees,Shipping margin,Manual charges,Revenue,Invoice,Invoice status,Billed,Collected,Outstanding,Overdue");
    expect(String(csv.body)).toContain(s.user.businessName);
  });
});
