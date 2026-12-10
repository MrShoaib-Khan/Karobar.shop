#!/usr/bin/env node
/**
 * The whole product, end to end over HTTP, against a production build on an in-memory DB:
 *
 *   MONGODB_URI= npm run build
 *   NEXT_MODE=start CRON_SECRET=e2e-cron-secret META_APP_SECRET=e2e-meta-secret ENABLE_MOCK_COURIER_ACTIONS=1 \
 *     PORT=3410 scripts/e2e/restart-dev.sh
 *   BASE_URL=http://localhost:3410 node scripts/e2e/release-journey.mjs
 *
 * The founder creates the first admin (scripts/create-admin.mjs) → invites a seller on a custom
 * plan → the seller signs up from the link with an SMS code → onboarding → products from a CSV →
 * WhatsApp (demo) → a customer chats with the AI through a signed Meta webhook and books an order →
 * the seller confirms → cheapest COD courier → delivered → COD remittance → the customer returns
 * one item on /track → refund → home, reports and the bell agree → month-end billing (cron) bills
 * commission, AI fee and free orders by the plan's rules, with the shipping margin kept out of the
 * lines → the admin switches into the shop, edits something (audit actor = admin), returns, and
 * records the invoice payment.
 *
 * Production builds don't return OTP codes, so they're read from the console SMS lines in
 * SERVER_LOG (default $TMPDIR/karobar-dev.log, which also gives the in-memory MONGODB_URI).
 * The script talks to that in-memory database directly for three things only: creating the admin
 * (the real script), pointing the demo WhatsApp channel at a webhook phone-number id, and moving
 * the shop's history into last month so the month-end run has a finished month to bill.
 * Never point it at a real database.
 */
import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { BASE, Client, check, leakedKeys, pngFile, section, summary } from "./lib.mjs";

const TMP = process.env.TMPDIR || "/tmp";
const SERVER_LOG = process.env.SERVER_LOG || path.join(TMP, "karobar-dev.log");
const CRON_SECRET = process.env.CRON_SECRET || "e2e-cron-secret";
const META_SECRET = process.env.META_APP_SECRET || "e2e-meta-secret";
const PHONE_NUMBER_ID = `e2e-${Date.now()}`;

const log = () => readFileSync(SERVER_LOG, "utf8");
const MONGODB_URI = log().match(/MONGODB_URI=(\S+)/)?.[1];
if (!MONGODB_URI || !/127\.0\.0\.1|localhost/.test(MONGODB_URI)) {
  console.error(`No in-memory MONGODB_URI in ${SERVER_LOG}. Start the server with scripts/e2e/restart-dev.sh first.`);
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = () => String(Math.floor(1_000_000 + Math.random() * 8_999_999));
const ipAddr = () => `10.${40 + Math.floor(Math.random() * 200)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const e164 = (local) => `+92${local.replace(/\D/g, "").slice(1)}`;
const today = () => new Date().toISOString().slice(0, 10);
const DAY = 86_400_000;
const PK = 5 * 3600_000;
const pct = (amount, p) => Math.round((amount * p) / 100);
const must = (r, what) => {
  if (r.status >= 300) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.body).slice(0, 400)}`);
  return r.data;
};

/** The newest SMS code sent to a phone (console SMS provider), after `since` log length. */
async function smsCode(phoneE164, since = 0) {
  for (let i = 0; i < 40; i++) {
    const line = log().slice(since).split("\n").filter((l) => l.includes(`[sms:console] to ${phoneE164}`)).at(-1);
    const code = line?.match(/\b(\d{6})\b/)?.[1];
    if (code) return code;
    await sleep(250);
  }
  return null;
}

const { MongoClient, ObjectId } = await import("mongodb");
const mongo = new MongoClient(MONGODB_URI);
await mongo.connect();
const db = mongo.db();

// ---------------------------------------------------------------------------
section("1. The founder creates the first admin");
// ---------------------------------------------------------------------------
const adminEmail = `founder${rnd()}@karobar.shop`;
const adminPassword = "Founder-Pass1";
const out = execFileSync(process.execPath, [path.join(import.meta.dirname, "..", "create-admin.mjs"), "--email", adminEmail, "--password", adminPassword, "--name", "Shoaib Khan"], {
  env: { ...process.env, MONGODB_URI },
  encoding: "utf8",
});
check("create-admin.mjs created the admin", /Created admin/.test(out), out);
const admin = new Client("admin", { "x-forwarded-for": ipAddr() });
must(await admin.post("/api/auth/login", { emailOrPhone: adminEmail, password: adminPassword }), "admin login");
const adminMe = must(await admin.get("/api/admin/me"), "admin me");
check("admin console opens for the founder", adminMe?.admin?.email === adminEmail || JSON.stringify(adminMe).includes(adminEmail), adminMe);
const adminPage = await admin.req("GET", "/admin", { raw: true });
check("/admin page renders (200)", adminPage.status === 200, adminPage.status);

// ---------------------------------------------------------------------------
section("2. Admin invites a business on a custom plan");
// ---------------------------------------------------------------------------
const PLAN = { planType: "custom", commissionPercent: 2.5, monthlyFee: 3000, aiFeePerOrder: 25, shippingMarkupPercent: 10, freeOrdersPerMonth: 1, notes: "Launch deal" };
const sellerLocal = `0301${rnd()}`;
const sellerPhone = e164(sellerLocal);
const sellerEmail = `hina${rnd()}@example.com`;
const invite = must(
  await admin.post("/api/admin/invites", { businessName: "Hina Lawn House", fullName: "Hina Shah", phone: sellerLocal, email: sellerEmail, plan: PLAN, send: { sms: true, email: true } }),
  "create invite"
);
check("invite sent by SMS and email (console providers)", invite.delivery.sms === "sent" && invite.delivery.email === "sent", invite.delivery);
const inviteToken = new URL(invite.link).searchParams.get("invite");
check("invite link carries a token", Boolean(inviteToken), invite.link);
const anon = new Client("anon", { "x-forwarded-for": ipAddr() });
const preview = must(await anon.get(`/api/auth/invites/${inviteToken}`), "invite preview");
check("invite preview pre-fills the business, hides plan amounts", preview.businessName === "Hina Lawn House" && preview.commissionPercent === undefined, preview);
const registerPage = await anon.req("GET", `/auth/register?invite=${inviteToken}`, { raw: true });
check("sign-up page with the invite renders", registerPage.status === 200, registerPage.status);

// ---------------------------------------------------------------------------
section("3. Seller signs up from the invite with an SMS code, then onboarding");
// ---------------------------------------------------------------------------
const seller = new Client("seller", { "x-forwarded-for": ipAddr() });
let mark = log().length;
must(await seller.post("/api/auth/otp/request", { phone: sellerLocal, purpose: "signup" }), "otp request");
const signupCode = await smsCode(sellerPhone, mark);
check("sign-up code arrived by SMS (not in the API response)", /^\d{6}$/.test(signupCode ?? ""), signupCode);
const signed = must(
  await seller.post("/api/auth/otp/verify", { purpose: "signup", phone: sellerLocal, code: signupCode, fullName: "Hina Shah", businessName: "Hina Lawn House", email: sellerEmail, password: "Hina-Pass1", inviteToken }),
  "signup"
);
const sellerId = signed.user.id;
check("seller account created and signed in", Boolean(sellerId), signed);
const billing = must(await seller.get("/api/billing"), "seller billing");
check("invite plan applied at sign-up", billing.plan?.planType === "custom" && billing.plan.commissionPercent === 2.5 && billing.plan.aiFeePerOrder === 25, billing.plan);
const invites = must(await admin.get("/api/admin/invites?status=accepted"), "invites");
check("admin sees the invite accepted", invites.items.some((i) => i.id === invite.invite.id && i.acceptedSeller?.id === sellerId), invites.items.map((i) => i.status));

must(await seller.patch("/api/onboarding", { step: "business", businessName: "Hina Lawn House", category: "clothing" }), "onboarding business");
must(await seller.patch("/api/onboarding", { step: "location", city: "Lahore", province: "Punjab", address: "Shop 12, Liberty Market, Gulberg III" }), "onboarding location");

// ---------------------------------------------------------------------------
section("4. Products from a CSV");
// ---------------------------------------------------------------------------
const csv = [
  "name,description,price,sale_price,stock,low_stock_threshold,category,sku,weight_grams,status",
  "Printed Lawn 3pc,Printed lawn with chiffon dupatta,4500,,20,5,Lawn,LAWN-3PC,700,active",
  "Embroidered Kurta,Cotton kurta with neck embroidery,3200,,15,3,Kurta,KRT-EMB,400,active",
  "Silk Dupatta,Pure silk,1800,,2,3,Dupatta,DUP-SLK,200,active",
].join("\n");
const csvForm = (mode) => {
  const f = new FormData();
  f.append("file", new File([csv], "products.csv", { type: "text/csv" }));
  f.append("mode", mode);
  return f;
};
const dry = must(await seller.upload("/api/products/import", csvForm("dry_run")), "csv dry run");
check("CSV dry run: 3 valid rows, nothing saved", JSON.stringify(dry).includes("3") && (await seller.get("/api/products")).data.total === 0, dry.summary ?? dry);
must(await seller.upload("/api/products/import", csvForm("commit")), "csv import");
const products = must(await seller.get("/api/products?limit=50"), "products").items;
const lawn = products.find((p) => p.name === "Printed Lawn 3pc");
const kurta = products.find((p) => p.name === "Embroidered Kurta");
check("3 products imported with price and stock", products.length === 3 && lawn?.price === 4500 && lawn.stockQuantity === 20, products.map((p) => `${p.name}:${p.price}:${p.stockQuantity}`));
must(await seller.patch("/api/onboarding", { step: "product", action: "done" }), "onboarding product");

// ---------------------------------------------------------------------------
section("5. WhatsApp (demo) and a customer chatting with the AI through the webhook");
// ---------------------------------------------------------------------------
const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
must(await seller.put("/api/settings/hours", { operatingHours: Object.fromEntries(WEEK.map((d) => [d, { open: "00:00", close: "23:59", closed: false }])) }), "open hours");
must(await seller.patch("/api/agent/settings", { enabled: true, canCreateOrders: true, confirmBeforeOrder: true }), "agent settings");
const wa = must(await seller.post("/api/channels/whatsapp/connect", { mode: "demo" }), "connect whatsapp demo");
check("WhatsApp connected in demo mode, AI on", wa.channel.status === "connected" && wa.channel.isDemo && wa.channel.agentEnabled, wa.channel);
must(await seller.patch("/api/onboarding", { step: "channel", action: "done" }), "onboarding channel");
const settingsNow = must(await seller.get("/api/onboarding"), "onboarding state");
check("onboarding complete", settingsNow.onboarding?.completed === true, settingsNow.onboarding);
// A demo channel has no Meta phone-number id; give it one so signed webhooks route to it.
await db.collection("channels").updateOne({ sellerId: new ObjectId(sellerId), type: "whatsapp" }, { $set: { externalAccountId: PHONE_NUMBER_ID } });

const customerLocal = `0333${rnd()}`;
const customerPhone = e164(customerLocal);
const meta = new Client("meta", { "x-forwarded-for": ipAddr() });
let seq = 0;
async function customerSays(text) {
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        id: "WABA",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { display_phone_number: "923000000000", phone_number_id: PHONE_NUMBER_ID },
              contacts: [{ profile: { name: "Ali Agent" }, wa_id: customerPhone.slice(1) }],
              messages: [{ from: customerPhone.slice(1), id: `wamid.e2e.${Date.now()}.${++seq}`, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: text } }],
            },
          },
        ],
      },
    ],
  });
  const sig = `sha256=${createHmac("sha256", META_SECRET).update(body).digest("hex")}`;
  const r = await meta.req("POST", "/api/webhooks/whatsapp", { headers: { "content-type": "application/json", "x-hub-signature-256": sig }, form: body });
  check(`webhook "${text.slice(0, 28).replace(/\n/g, " ")}" accepted`, r.status === 200 && r.data?.received === 1, r.body);
  // The webhook answers first and handles the message after the response: wait for the reply.
  for (let i = 0; i < 60; i++) {
    await sleep(250);
    const list = must(await seller.get(`/api/conversations?search=${encodeURIComponent(customerLocal.slice(1))}`), "conversations").items;
    const conv = list[0];
    if (!conv) continue;
    const msgs = must(await seller.get(`/api/conversations/${conv.id}/messages?limit=200`), "messages").items;
    const lastIn = msgs.map((m) => m.direction).lastIndexOf("inbound");
    const replies = msgs.slice(lastIn + 1).filter((m) => m.direction === "outbound");
    if (lastIn >= 0 && msgs[lastIn].text === text && replies.length) return { conv, replies: replies.map((m) => m.text ?? "").join("\n") };
  }
  return { conv: null, replies: "" };
}
const forged = await meta.req("POST", "/api/webhooks/whatsapp", { headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=00" }, form: "{}" });
check("unsigned webhook refused (401)", forged.status === 401, forged.status);

let t = await customerSays("Printed Lawn 3pc kitne ka hai?");
check("AI quotes the real price from the catalogue", t.replies.includes("Rs 4,500"), t.replies);
t = await customerSays("Product: Printed Lawn 3pc x2\nNaam: Ali Agent\nAddress: House 12, Street 4, Model Town\nCity: Lahore");
check("order form → summary Rs 9,000 (the name 'Agent' doesn't hand off)", t.replies.includes("Rs 9,000") && /confirm/i.test(t.replies), t.replies);
let conv = must(await seller.get(`/api/conversations/${t.conv.id}`), "conversation");
check("chat not handed to the seller", conv.conversation.handoff === false, conv.conversation);
t = await customerSays("haan");
const orderNumber = t.replies.match(/KRB-\d+/)?.[0];
check("customer confirms → AI books the order", Boolean(orderNumber), t.replies);
conv = must(await seller.get(`/api/conversations/${t.conv.id}`), "conversation");
const aiOrderId = conv.orders?.[0]?.id;
let aiOrder = must(await seller.get(`/api/orders/${aiOrderId}`), "ai order");
check("AI order: WhatsApp, by the agent, COD Rs 9,000, pending", aiOrder.channel === "whatsapp" && aiOrder.createdBy?.type === "agent" && aiOrder.total === 9000 && aiOrder.paymentMethod === "cod" && aiOrder.status === "pending", aiOrder);
t = await customerSays("mujhe insaan se baat karni hai");
conv = must(await seller.get(`/api/conversations/${t.conv.id}`), "conversation");
check("asking for a person hands the chat to the seller", conv.conversation.handoff === true && conv.conversation.handoffReason === "human_request", conv.conversation);

// ---------------------------------------------------------------------------
section("6. Seller confirms, books the cheapest COD courier, parcel delivered");
// ---------------------------------------------------------------------------
async function shipAndDeliver(orderId) {
  must(await seller.post(`/api/orders/${orderId}/status`, { to: "confirmed" }), "confirm");
  const ctx = must(await seller.get(`/api/shipping/orders/${orderId}`), "booking context").booking;
  const cheapest = ctx.quotes.quotes.filter((q) => q.available && q.supportsCod).sort((a, b) => a.total - b.total)[0];
  const shipment = must(await seller.post("/api/shipping/book", { orderId }), "book");
  for (const to of ["picked_up", "in_transit", "out_for_delivery", "delivered"]) must(await seller.post(`/api/shipments/${shipment.id}/advance`, { to }), `advance ${to}`);
  return { ctx, cheapest, shipment: must(await seller.get(`/api/shipments/${shipment.id}`), "shipment") };
}
// A manual order delivered first: the plan's one free order this month.
const manual = must(
  await seller.post("/api/orders", { customer: { name: "Sana Malik", phone: `0300${rnd()}` }, items: [{ productId: kurta.id, quantity: 1 }], shippingAddress: { line1: "House 5, Street 2", area: "Clifton", city: "Karachi" }, paymentMethod: "cod", channel: "manual" }),
  "manual order"
);
const m = await shipAndDeliver(manual.id);
await sleep(1100); // the AI order is delivered strictly later
const a = await shipAndDeliver(aiOrderId);
check("booked the cheapest courier that collects cash", a.shipment.courier === a.cheapest?.courier && a.ctx.recommended === a.cheapest?.courier, { booked: a.shipment.courier, cheapest: a.cheapest });
check("seller sees one price, no courier cost / markup", !/courierCost|markup|breakdown/i.test(JSON.stringify(a.ctx.quotes)), Object.keys(a.ctx.quotes.quotes[0] ?? {}));
aiOrder = must(await seller.get(`/api/orders/${aiOrderId}`), "ai order");
check("delivered → paid by the rider, COD Rs 9,000 expected from the courier", aiOrder.status === "delivered" && aiOrder.paymentStatus === "paid" && aiOrder.amountPaid === 9000, { status: aiOrder.status, pay: aiOrder.paymentStatus });
const lawnAfter = must(await seller.get(`/api/products/${lawn.id}`), "lawn").product.stockQuantity;
check("stock 20 → 18", lawnAfter === 18, lawnAfter);

// ---------------------------------------------------------------------------
section("7. COD remittance from the courier's statement");
// ---------------------------------------------------------------------------
const before = must(await seller.get("/api/ledger/summary"), "ledger");
for (const s of [m.shipment, a.shipment]) {
  const statement = `Consignment No,COD Amount\n${s.trackingNumber},${s.codAmount}\n`;
  must(await seller.post("/api/ledger/remittances", { courier: s.courier, remittedAt: today(), reference: `STMT-${rnd()}`, csv: statement }), "remittance");
}
const afterRemit = must(await seller.get("/api/ledger/summary"), "ledger");
check("COD received for both parcels (Rs 12,200)", afterRemit.codReceived - before.codReceived === 12200, { before: before.codReceived, after: afterRemit.codReceived });
const cod = must(await seller.get("/api/ledger/cod"), "cod");
check("nothing left with couriers", cod.items.filter((i) => [manual.orderNumber, orderNumber].includes(i.orderNumber)).every((i) => i.outstanding === 0), cod.items.slice(0, 2));

// ---------------------------------------------------------------------------
section("8. Customer returns one of the two suits on /track → refund");
// ---------------------------------------------------------------------------
const trackToken = must(await seller.get(`/api/returns/order/${aiOrderId}`), "order returns").trackUrl.split("/").pop();
const trackPage = await anon.req("GET", `/track/${trackToken}`, { raw: true });
check("/track page renders", trackPage.status === 200, trackPage.status);
const view = must(await anon.get(`/api/track/${trackToken}`), "track view");
check("tracking page: delivered, nothing internal", view.courier?.events?.[0]?.text === "Delivered" && leakedKeys(view).length === 0, view.courier?.events?.[0]);
const customer = new Client("customer", { "x-forwarded-for": ipAddr() });
mark = log().length;
must(await customer.post(`/api/track/${trackToken}/otp`), "track otp");
const trackCode = await smsCode(customerPhone, mark);
check("customer got an SMS code", /^\d{6}$/.test(trackCode ?? ""), trackCode);
must(await customer.post(`/api/track/${trackToken}/verify`, { code: trackCode }), "track verify");
const form = new FormData();
form.append("data", JSON.stringify({ items: [{ orderItemId: aiOrder.items[0].id, quantity: 1 }], reason: "damaged", description: "Dye bleeding on the shirt", resolution: "refund", refundAccount: { method: "easypaisa", accountTitle: "Ali Agent", accountNumber: customerLocal } }));
form.append("photos", pngFile("stain.png"));
const request = must(await customer.upload(`/api/track/${trackToken}/returns`, form), "return request");
check("partial return requested (1 of 2)", request.status === "requested" && request.items[0].quantity === 1, request);
must(await seller.post(`/api/returns/${request.id}/approve`, { resolution: "refund", requiresReturn: true, items: [{ orderItemId: aiOrder.items[0].id, quantity: 1 }] }), "approve");
const received = must(await seller.post(`/api/returns/${request.id}/receive`, { action: "restock" }), "receive");
const refund = received.refunds?.[0];
check("refund due Rs 4,500 to EasyPaisa", refund?.amount === 4500 && refund.method === "easypaisa" && refund.status === "pending", received.refunds);
must(await seller.post(`/api/refunds/${refund.id}/complete`, { reference: `EP-${rnd()}` }), "complete refund");
aiOrder = must(await seller.get(`/api/orders/${aiOrderId}`), "ai order");
check("order partially refunded (Rs 4,500 of 9,000)", aiOrder.paymentStatus === "partially_refunded" && aiOrder.amountRefunded === 4500, aiOrder.paymentStatus);
check("returned suit back in stock (19)", must(await seller.get(`/api/products/${lawn.id}`), "lawn").product.stockQuantity === 19);

// ---------------------------------------------------------------------------
section("9. Home, reports and the bell reflect all of it");
// ---------------------------------------------------------------------------
const home = must(await seller.get("/api/analytics/home?range=today"), "home");
check("home: 2 orders today worth Rs 12,200", home.today.orders === 2 && home.today.ordersValue === 12200, home.today);
check("home: recent orders list both", [manual.orderNumber, orderNumber].every((n) => home.recentOrders.some((o) => o.orderNumber === n)), home.recentOrders.map((o) => o.orderNumber));
check("home: chat needing a reply is on the to-do list", home.attention.some((i) => i.kind === "chats" && i.count === 1), home.attention.map((i) => `${i.kind}:${i.count}`));
const sales = must(await seller.get("/api/analytics/reports?report=sales&range=today"), "sales report");
check("reports: delivered sales Rs 7,700 after the refund (3,200 + 9,000 − 4,500)", sales.totals.deliveredSales.value === 7700, sales.totals.deliveredSales);
const ordersReport = must(await seller.get("/api/analytics/reports?report=orders&range=today"), "orders report");
check("reports: half the orders came from the AI", ordersReport.totals.orders.value === 2 && ordersReport.totals.aiShare.value === 50, ordersReport.totals);
const money = must(await seller.get("/api/analytics/reports?report=money&range=today"), "money report");
check("reports: refunds Rs 4,500, COD outstanding 0", money.period.refunds === 4500 && money.codOutstanding === 0, { refunds: money.period.refunds, codOutstanding: money.codOutstanding });
const bell = must(await seller.get("/api/notifications?limit=50"), "notifications");
const types = new Set(bell.items.map((n) => n.type));
for (const type of ["new_order", "handoff", "return_requested", "refund_due"]) check(`bell: ${type} notification`, types.has(type), [...types]);
check("bell: unread count", bell.unread >= 4, bell.unread);
const handoffNote = bell.items.find((n) => n.type === "handoff");
check("handoff notification links to the chats needing a reply", handoffNote?.link === "/dashboard/inbox?filter=attention", handoffNote);

// ---------------------------------------------------------------------------
section("10. Admin switches into the shop, edits, returns");
// ---------------------------------------------------------------------------
must(await admin.post("/api/admin/impersonate", { sellerId }), "switch in");
const asSeller = must(await admin.get("/api/me"), "me as seller");
check("admin now sees the seller's shop (Viewing as …)", JSON.stringify(asSeller).includes("Hina Lawn House") && JSON.stringify(asSeller).includes("impersonat"), Object.keys(asSeller));
must(await admin.post(`/api/orders/${manual.id}/notes`, { text: "Checked by Karobar support" }), "admin note");
const audit = must(await admin.get(`/api/orders/${manual.id}/audit`), "order audit");
const entries = Array.isArray(audit) ? audit : audit.items ?? audit.auditLog ?? [];
const noteEntry = entries.find((e) => /note/i.test(e.action ?? ""));
check("order audit: the change is by the admin, not the seller", noteEntry?.actor?.type === "admin" || noteEntry?.by?.type === "admin", noteEntry);
must(await admin.post("/api/admin/impersonate/stop", {}), "return to admin");
const back = await admin.get("/api/admin/me");
check("back in the admin console", back.status === 200, back.status);
const activity = must(await admin.get("/api/admin/activity?limit=20"), "activity");
check("activity log has the switch-in and return", ["impersonation.start", "impersonation.stop"].every((x) => activity.items.some((l) => l.action === x)), activity.items.map((l) => l.action).slice(0, 6));

// ---------------------------------------------------------------------------
section("11. Month-end billing: commission, AI fee, free orders, shipping margin");
// ---------------------------------------------------------------------------
const preCron = await admin.get("/api/cron/billing/monthly");
check("billing cron needs the secret", preCron.status === 401, preCron.status);
// Move this shop's history into the middle of last month (Pakistan time) so it is a finished month.
const now = new Date();
const pkNow = new Date(now.getTime() + PK);
const prevY = pkNow.getUTCMonth() === 0 ? pkNow.getUTCFullYear() - 1 : pkNow.getUTCFullYear();
const prevM = pkNow.getUTCMonth() === 0 ? 12 : pkNow.getUTCMonth();
const periodKey = `${prevY}-${String(prevM).padStart(2, "0")}`;
const monthStart = Date.UTC(prevY, prevM - 1, 1) - PK;
const monthEnd = Date.UTC(prevY, prevM, 1) - PK;
const shift = now.getTime() - (monthStart + 14 * DAY);
const shiftDates = (v) => {
  if (v instanceof Date) return new Date(v.getTime() - shift);
  if (Array.isArray(v)) return v.map(shiftDates);
  if (v && typeof v === "object" && !(v instanceof ObjectId) && v.constructor === Object) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shiftDates(x)]));
  return v;
};
const sid = new ObjectId(sellerId);
let moved = 0;
for (const { name } of await db.listCollections().toArray()) {
  const coll = db.collection(name);
  const filter = name === "users" ? { _id: sid } : { sellerId: sid };
  for (const doc of await coll.find(filter).toArray()) {
    const { _id, ...rest } = doc;
    await coll.replaceOne({ _id }, { ...shiftDates(rest) });
    moved++;
  }
}
check(`shop history moved into ${periodKey}`, moved > 20, moved);
const preview2 = must(await admin.get(`/api/admin/sellers/${sellerId}/bill?month=${periodKey}`), "bill preview");
const cron = await new Client("cron").get(`/api/cron/billing/monthly?month=${periodKey}`, { headers: { authorization: `Bearer ${CRON_SECRET}` } });
check("cron issued the month's invoices", cron.status === 200 && cron.data?.invoices?.issued?.length >= 1, cron.body);
const again = await new Client("cron").get(`/api/cron/billing/monthly?month=${periodKey}`, { headers: { authorization: `Bearer ${CRON_SECRET}` } });
check("re-running the cron never bills twice", again.data?.invoices?.issued?.length === 0, again.data?.invoices);
const invList = must(await admin.get(`/api/admin/invoices?sellerId=${sellerId}&periodKey=${periodKey}`), "invoices").items;
check("one invoice for the seller", invList.length === 1, invList.length);
const invoice = must(await admin.get(`/api/admin/invoices/${invList[0].id}`), "invoice");
const lines = invoice.lines ?? invoice.invoice?.lines ?? [];
const line = (type) => lines.filter((l) => l.type === type).reduce((s, l) => s + l.amount, 0);
const plan = await db.collection("pricingplans").findOne({ sellerId: sid, isActive: true });
const daysInMonth = Math.round((monthEnd - monthStart) / DAY);
const feeDays = Math.max(1, Math.ceil((monthEnd - plan.validFrom.getTime()) / DAY));
const expected = {
  monthlyFee: Math.round((3000 * feeDays) / daysInMonth),
  // The first delivered order (the manual one) is the free one; the AI order pays on 9,000 − 4,500 refunded.
  commission: pct(9000 - 4500, 2.5),
  aiFee: 25,
};
check(`monthly fee pro-rated for the first month (${feeDays}/${daysInMonth} days = Rs ${expected.monthlyFee})`, line("monthly_fee") === expected.monthlyFee, lines);
check(`commission 2.5% on Rs 4,500 after 1 free order = Rs ${expected.commission}`, line("commission") === expected.commission, lines.filter((l) => l.type === "commission"));
check("AI fee: 1 AI order × Rs 25", line("ai_fee") === expected.aiFee, lines.filter((l) => l.type === "ai_fee"));
check("shipping margin is revenue but never an invoice line", lines.every((l) => !/ship/i.test(l.type)) && (preview2.revenue?.shippingMargin ?? 0) > 0, { revenue: preview2.revenue });
const total = invoice.total ?? invoice.invoice?.total;
check(`invoice total = Rs ${expected.monthlyFee + expected.commission + expected.aiFee}`, total === expected.monthlyFee + expected.commission + expected.aiFee, total);
const sellerBilling = must(await seller.get("/api/billing"), "seller billing");
check("seller sees the invoice under Plan & billing", sellerBilling.invoices?.some((i) => i.id === invList[0].id || i.invoiceNumber === invList[0].invoiceNumber), sellerBilling.invoices);
const invNote = must(await seller.get("/api/notifications?limit=50"), "notifications").items.find((n) => n.type === "invoice");
check("seller notified about the invoice", Boolean(invNote), invNote);

// ---------------------------------------------------------------------------
section("12. Admin records the invoice payment");
// ---------------------------------------------------------------------------
const paid = must(await admin.post(`/api/admin/invoices/${invList[0].id}/pay`, { amount: total, method: "bank_transfer", reference: `IBFT-${rnd()}` }), "pay invoice");
const paidInvoice = must(await admin.get(`/api/admin/invoices/${invList[0].id}`), "invoice");
check("invoice paid in full", (paidInvoice.status ?? paidInvoice.invoice?.status) === "paid", paid);
const finance = must(await admin.get(`/api/admin/finance?month=${periodKey}`), "finance");
check("finance dashboard counts the revenue", JSON.stringify(finance).includes(String(total)), Object.keys(finance));

await mongo.close();
console.log(`\nBase: ${BASE}`);
process.exit(summary() ? 1 : 0);
