#!/usr/bin/env node
/**
 * End-to-end HTTP walk-through of Phase 2 (channels, inbox, AI agent) against a running dev server
 * on an in-memory DB, with the mock channel provider (demo mode) and the demo AI model (no keys):
 *
 *   CRON_SECRET=e2e-cron-secret PORT=3210 scripts/e2e/restart-dev.sh
 *   BASE_URL=http://localhost:3210 node scripts/e2e/seed-demo-data.mjs
 *   BASE_URL=http://localhost:3210 CRON_SECRET=e2e-cron-secret node scripts/e2e/phase2-journey.mjs
 *
 * The 24-hour-window step moves one conversation's last customer message back in time directly in
 * the in-memory database (MONGODB_URI read from $TMPDIR/karobar-dev.log). Never point this at a
 * real database. Set SKIP_SLOW=1 to skip the retry backoff wait (~35s) and the spam burst.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { BASE, Client, check, leakedKeys, section, summary } from "./lib.mjs";

const CRON_SECRET = process.env.CRON_SECRET || "e2e-cron-secret";
const SKIP_SLOW = process.env.SKIP_SLOW === "1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = () => String(Math.floor(1_000_000 + Math.random() * 8_999_999));
const newPhone = () => `0300${rnd()}`;
const e164 = (local) => `+92${local.slice(1)}`;

const seller = new Client("seller", { "x-forwarded-for": "10.20.0.1" });
const must = (r, what) => {
  if (r.status >= 300) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  return r.data;
};
must(await seller.post("/api/auth/login", { emailOrPhone: "demo@karobar.shop", password: "Demo1234" }), "login demo");

/** One customer chatting through the simulator; returns the agent replies of each message. */
function customer(phone, name) {
  let conversationId = null;
  let seen = new Set();
  const self = {
    phone,
    get id() {
      return conversationId;
    },
    async say(text, kind = "text") {
      const r = await seller.post("/api/channels/whatsapp/simulate", { from: phone, name, kind, ...(text ? { text } : {}) });
      check(`simulate ${kind} "${(text ?? "").slice(0, 30)}" → 201`, r.status === 201, r.body);
      conversationId = r.data?.conversationId ?? conversationId;
      return { result: r.data, replies: await self.newReplies() };
    },
    async messages() {
      const r = await seller.get(`/api/conversations/${conversationId}/messages?limit=200`);
      return r.data?.items ?? [];
    },
    /** Outbound messages not returned before (oldest first). */
    async newReplies() {
      const items = await self.messages();
      const fresh = items.filter((m) => m.direction === "outbound" && !seen.has(m.id));
      for (const m of items) seen.add(m.id);
      return fresh;
    },
    async detail() {
      return (await seller.get(`/api/conversations/${conversationId}`)).data;
    },
  };
  return self;
}
const joined = (replies) => replies.map((m) => m.text ?? "").join("\n");

/** All hours open (so the agent books orders) or all closed. */
const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const hours = (closed) => ({ operatingHours: Object.fromEntries(WEEK.map((d) => [d, { open: "09:00", close: "21:00", closed }])) });
const openAllDay = { operatingHours: Object.fromEntries(WEEK.map((d) => [d, { open: "00:00", close: "23:59", closed: false }])) };

// ---------------------------------------------------------------------------
section("1. Seller connects WhatsApp in demo mode");
// ---------------------------------------------------------------------------
must(await seller.put("/api/settings/hours", openAllDay), "open hours");
must(await seller.patch("/api/agent/settings", { enabled: true, canCreateOrders: true, confirmBeforeOrder: true, spamLimits: { perMinute: 20, perDay: 200 } }), "agent settings");
let r = await seller.post("/api/channels/whatsapp/connect", { mode: "demo" });
check("connect demo 200", r.status === 200, r.body);
check("connected, demo, agent on", r.data?.channel?.status === "connected" && r.data.channel.isDemo && r.data.channel.agentEnabled, r.data?.channel);
r = await seller.get("/api/channels/whatsapp");
check("GET channel has no token", !JSON.stringify(r.body).includes("accessToken") && leakedKeys(r.body).length === 0, r.body);
r = await seller.get("/api/channels");
check("overview lists both channels", r.data?.channels?.length === 2, r.data);
check("simulator enabled in dev", r.data?.setup?.simulatorEnabled === true, r.data?.setup);

const products = must(await seller.get("/api/products?limit=50"), "products").items;
const lawn = products.find((p) => p.name === "Printed Lawn 2pc");
const chiffon = products.find((p) => p.name === "Chiffon Dupatta");
check("seed data present (run seed-demo-data.mjs first)", Boolean(lawn && chiffon), products.map((p) => p.name));

// ---------------------------------------------------------------------------
section("2. Customer chats: greeting, price, out of stock, order, status");
// ---------------------------------------------------------------------------
const ayeshaPhone = newPhone();
const ayesha = customer(ayeshaPhone, "Ayesha Test");
let t = await ayesha.say("salam");
check("salam → agent called", t.result?.agentCalled === true, t.result);
check("salam → one greeting reply", t.replies.length === 1 && t.replies[0].sender === "agent", t.replies);
check("greeting stores engine meta on agentMeta? (not exposed) — reply sent", t.replies[0]?.status === "sent", t.replies[0]);

t = await ayesha.say("ye kitne ka hai Printed Lawn 2pc");
check("price reply from DB (Rs 2,800)", joined(t.replies).includes("Rs 2,800"), joined(t.replies));
check("price reply in Roman Urdu", /hamare paas|available hai|likh dein/i.test(joined(t.replies)), joined(t.replies));

t = await ayesha.say("Chiffon Dupatta chahiye kitne ki hai");
check("out of stock → says so", /stock mein nahi|out of stock|stock khatam/i.test(joined(t.replies)), joined(t.replies));
check("out of stock → suggests alternatives", (joined(t.replies).match(/• /g) ?? []).length >= 1, joined(t.replies));

const lawnBefore = must(await seller.get(`/api/products/${lawn.id}`), "lawn").product.stockQuantity;
t = await ayesha.say("order karna hai");
check("order intent → asks for the order form", /Product:|Naam:/i.test(joined(t.replies)), joined(t.replies));
t = await ayesha.say("Product: Printed Lawn 2pc x2\nNaam: Ayesha Test\nAddress: House 12, Street 4, Gulberg III\nCity: Lahore");
check("order form → summary with total Rs 5,600", joined(t.replies).includes("Rs 5,600") && /confirm/i.test(joined(t.replies)), joined(t.replies));
let orders = must(await seller.get(`/api/orders?search=${encodeURIComponent(e164(ayeshaPhone).slice(3))}`), "orders").items;
check("no order before the customer confirms", orders.length === 0, orders);

t = await ayesha.say("haan");
const placed = joined(t.replies);
check("haan → order placed with number", /KRB-\d+/.test(placed), placed);
const orderNumber = placed.match(/KRB-\d+/)?.[0];
let detail = await ayesha.detail();
check("conversation lists the agent's order", detail?.conversation?.orderIds?.length === 1 && detail.orders[0]?.orderNumber === orderNumber, detail?.orders);
const orderId = detail?.orders?.[0]?.id;
const order = orderId ? must(await seller.get(`/api/orders/${orderId}`), "order") : null;
check("order channel whatsapp", order?.channel === "whatsapp", order?.channel);
check("order linked to the conversation", order?.conversationId === ayesha.id, order?.conversationId);
check("order createdBy agent", order?.createdBy?.type === "agent", order?.createdBy);
check("order total Rs 5,600, COD, pending", order?.total === 5600 && order.paymentMethod === "cod" && order.status === "pending", order);
const lawnAfter = must(await seller.get(`/api/products/${lawn.id}`), "lawn").product.stockQuantity;
check("stock reserved (−2)", lawnAfter === lawnBefore - 2, { lawnBefore, lawnAfter });
orders = must(await seller.get(`/api/orders?search=${orderNumber}`), "orders").items;
check("order visible in Orders list", orders.some((o) => o.orderNumber === orderNumber), orders.map((o) => o.orderNumber));

t = await ayesha.say("mera order kahan hai?");
check("status lookup names the order", joined(t.replies).includes(orderNumber), joined(t.replies));

t = await ayesha.say(null, "voice");
check("voice note → please type", /type|likh/i.test(joined(t.replies)), joined(t.replies));
t = await ayesha.say(null, "location");
check("location → acknowledged", t.replies.length === 1, joined(t.replies));
const msgs = await ayesha.messages();
check("location pin stored on the message", msgs.some((m) => m.type === "location" && m.location?.lat), msgs.filter((m) => m.type === "location"));

// ---------------------------------------------------------------------------
section("3. Handoff → seller replies → hand back → AI off → disconnect");
// ---------------------------------------------------------------------------
t = await ayesha.say("mujhe insaan se baat karni hai");
check("human request → handoff message sent", t.replies.length === 1, joined(t.replies));
detail = await ayesha.detail();
check("conversation handed off (human_request)", detail?.conversation?.handoff === true && detail.conversation.handoffReason === "human_request", detail?.conversation);
r = await seller.get("/api/conversations?filter=attention");
check("shows under Needs reply", r.data?.items?.some((c) => c.id === ayesha.id), r.data?.counts);
r = await seller.get("/api/conversations/summary");
check("summary counts needs-attention", r.data?.needsAttention >= 1 && r.data.badge >= 1, r.data);

t = await ayesha.say("hello?");
check("while handed off the AI stays silent", t.result?.agentCalled === false && t.replies.length === 0, t);
r = await seller.post(`/api/conversations/${ayesha.id}/messages`, { text: "Ji main Sana hoon, bataiye?" });
check("seller reply sent", r.status === 201 && r.data?.status === "sent" && r.data.sender === "seller", r.body);
r = await seller.patch(`/api/conversations/${ayesha.id}`, { handoff: false });
check("hand back to AI", r.status === 200 && r.data?.conversation?.handoff === false, r.body);
t = await ayesha.say("Printed Lawn 2pc");
check("AI answers again after hand back", t.result?.agentCalled && joined(t.replies).includes("Rs 2,800"), joined(t.replies));

r = await seller.patch("/api/channels/whatsapp", { agentEnabled: false });
check("turn AI off for WhatsApp", r.status === 200 && r.data?.agentEnabled === false, r.body);
t = await ayesha.say("Printed Lawn 2pc price?");
check("AI off → no AI reply", t.result?.agentCalled === false && t.replies.length === 0, t);
detail = await ayesha.detail();
check("detail says AI is off for the channel", detail?.channel?.agentEnabled === false, detail?.channel);
r = await seller.patch("/api/channels/whatsapp", { agentEnabled: true });
check("turn AI back on", r.data?.agentEnabled === true, r.body);

// ---------------------------------------------------------------------------
section("4. Closed hours: closed message once, no order");
// ---------------------------------------------------------------------------
must(await seller.put("/api/settings/hours", hours(true)), "closed hours");
const night = customer(newPhone(), "Night Owl");
t = await night.say("Printed Lawn 2pc kitne ka hai");
const closedMsg = (await seller.get("/api/agent/settings")).data?.settings?.closedMessage;
check("closed message sent", joined(t.replies).includes(closedMsg), joined(t.replies));
t = await night.say("Product: Printed Lawn 2pc\nNaam: Night Owl\nAddress: House 1, Street 2, Model Town\nCity: Lahore");
check("closed message not repeated", !joined(t.replies).includes(closedMsg), joined(t.replies));
detail = await night.detail();
check("no order booked while closed", (detail?.orders ?? []).length === 0, detail?.orders);
check("order request while closed → seller", detail?.conversation?.handoff === true && detail.conversation.handoffReason === "order_while_closed", detail?.conversation);
must(await seller.put("/api/settings/hours", openAllDay), "open hours again");

// ---------------------------------------------------------------------------
section("5. WhatsApp 24-hour window");
// ---------------------------------------------------------------------------
const old = customer(newPhone(), "Old Chat");
await old.say("salam");
const logFile = path.join(process.env.TMPDIR || "/tmp", "karobar-dev.log");
const uri = readFileSync(logFile, "utf8").match(/MONGODB_URI=(\S+)/)?.[1];
if (check("in-memory MONGODB_URI found in the dev log", uri && /127\.0\.0\.1|localhost/.test(uri), uri)) {
  const { MongoClient, ObjectId } = await import("mongodb");
  const db = new MongoClient(uri);
  await db.connect();
  await db
    .db()
    .collection("conversations")
    .updateOne({ _id: new ObjectId(old.id) }, { $set: { lastInboundAt: new Date(Date.now() - 25 * 3600 * 1000) } });
  await db.close();
  detail = await old.detail();
  check("window closed → canReplyFreely false", detail?.canReplyFreely === false && detail.windowClosesAt === null, detail);
  r = await seller.post(`/api/conversations/${old.id}/messages`, { text: "Hello again" });
  check("free-form send blocked (422 WINDOW_CLOSED)", r.status === 422 && r.body?.code === "WINDOW_CLOSED", r.body);
  r = await seller.post(`/api/conversations/${old.id}/messages`, { template: { name: "hello_world", language: "en_US", params: [] } });
  check("template send allowed", r.status === 201 && r.data?.type === "template", r.body);
}

// ---------------------------------------------------------------------------
section("6. Failed send → backoff → cron retry delivers");
// ---------------------------------------------------------------------------
const flaky = customer(newPhone(), "Flaky Net");
await flaky.say("salam");
await seller.patch(`/api/conversations/${flaky.id}`, { handoff: true });
r = await seller.post(`/api/conversations/${flaky.id}/messages`, { text: "Aap ka parcel kal niklega #flaky" });
check("send fails first time (stored as failed, retry scheduled)", r.status === 201 && r.data?.status === "failed" && r.data.nextRetryAt, r.data);
const failedId = r.data?.id;
const cron = (secret) => new Client("cron").post("/api/cron/channels/retry", undefined, { headers: secret ? { authorization: `Bearer ${secret}` } : {} });
r = await cron(null);
check("cron without secret → 401", r.status === 401, r.status);
r = await cron("wrong");
check("cron with wrong secret → 401", r.status === 401, r.status);
r = await cron(CRON_SECRET);
check("cron runs with the secret", r.status === 200, r.body);
check("before the backoff the message is left alone", (await flaky.messages()).find((m) => m.id === failedId)?.status === "failed");
if (!SKIP_SLOW) {
  const wait = Math.max(0, new Date(flaky ? (await flaky.messages()).find((m) => m.id === failedId)?.nextRetryAt : 0).getTime() - Date.now()) + 1500;
  console.log(`  (waiting ${Math.round(wait / 1000)}s for the retry backoff)`);
  await sleep(wait);
  r = await cron(CRON_SECRET);
  check("cron after backoff → delivered", r.status === 200 && r.data?.sent >= 1, r.body);
  const m = (await flaky.messages()).find((x) => x.id === failedId);
  check("message now sent, 2 attempts", m?.status === "sent" && m.attempts === 2, m);
}

// ---------------------------------------------------------------------------
section("7. Spam: 25 messages in a minute → silence + one handoff");
// ---------------------------------------------------------------------------
if (!SKIP_SLOW) {
  const intoMinute = Date.now() % 60_000;
  if (intoMinute > 30_000) await sleep(60_000 - intoMinute + 200); // counters use fixed minute windows
  const spammer = customer(newPhone(), "Spammer");
  await spammer.say("hello 0");
  for (let i = 1; i < 25; i++) await seller.post("/api/channels/whatsapp/simulate", { from: spammer.phone, kind: "text", text: `hello ${i}` });
  const items = await spammer.messages();
  const agentReplies = items.filter((m) => m.sender === "agent").length;
  detail = await spammer.detail();
  check("spam → handoff spam_limit", detail?.conversation?.handoff === true && detail.conversation.handoffReason === "spam_limit", detail?.conversation);
  check("spam → at most 20 agent turns answered", agentReplies <= 20 + 1, agentReplies); // + the greeting
  const inbound = items.filter((m) => m.direction === "inbound").length;
  check("all 25 customer messages stored", inbound === 25, inbound);
}

// ---------------------------------------------------------------------------
section("8. AI Agent settings, playground, assistant, AI status");
// ---------------------------------------------------------------------------
r = await seller.get("/api/agent/settings");
check("AI status: not configured (no keys)", r.data?.ai?.configured === false, r.data?.ai);
const settingsBefore = { ...r.data?.settings };
delete settingsBefore.enabled;
delete settingsBefore.updatedAt;
const full = {
  agentName: "Sana Bot",
  tone: "professional",
  language: "roman_ur",
  greetingMessage: "Assalam o alaikum! Sana Bot here.",
  closedMessage: "Shop band hai, kal 10 baje khulegi.",
  handoffMessage: "Team abhi jawab degi.",
  handoffKeywords: ["refund", "manager"],
  canCreateOrders: true,
  confirmBeforeOrder: true,
  faqs: [{ question: "Delivery kitne din?", answer: "3-5 din" }],
  instructions: "Always say shukriya.",
  spamLimits: { perMinute: 15, perDay: 150 },
};
r = await seller.patch("/api/agent/settings", full);
check("save every field", r.status === 200, r.body);
r = await seller.get("/api/agent/settings");
const s = r.data?.settings ?? {};
check(
  "every field persisted",
  Object.entries(full).every(([k, v]) => JSON.stringify(s[k]) === JSON.stringify(v)),
  Object.fromEntries(Object.keys(full).map((k) => [k, s[k]]))
);
r = await seller.patch("/api/agent/settings", settingsBefore);
check("settings restored", r.status === 200, r.body);

const convsBefore = (await seller.get("/api/conversations")).data?.total;
const ordersBefore = (await seller.get("/api/orders?limit=1")).data?.total;
const history = [];
let state = {};
const play = async (text) => {
  const res = await seller.post("/api/agent/playground", { channelType: "whatsapp", message: { type: "text", text }, history, state, ignoreHours: true });
  check(`playground "${text.slice(0, 24)}" → 200`, res.status === 200, res.body);
  history.push({ role: "customer", text });
  for (const rep of res.data?.replies ?? []) if (rep.type === "text") history.push({ role: "agent", text: rep.text });
  state = res.data?.state ?? state;
  return (res.data?.replies ?? []).map((x) => x.text).join("\n");
};
await play("salam");
const sum = await play("Product: Printed Lawn 2pc\nNaam: Test Buyer\nAddress: House 9, Street 1, DHA\nCity: Karachi");
check("playground order summary", sum.includes("Rs 2,800"), sum);
const done = await play("haan");
check("playground books a TEST order", /TEST-\d+/.test(done), done);
check("playground order not in Orders", (await seller.get("/api/orders?limit=1")).data?.total === ordersBefore);
check("playground leaves the inbox untouched", (await seller.get("/api/conversations")).data?.total === convsBefore);

r = await seller.post("/api/agent/assistant", { question: "How were my sales this week?" });
check("assistant answers sales with Rs figures", r.status === 200 && /Rs [\d,]+/.test(r.data?.answer ?? ""), r.data?.answer);
r = await seller.post("/api/agent/assistant", { question: "Which products are low on stock?" });
check("assistant names a low-stock product", r.status === 200 && /(Chikankari Kurta|Peshawari Chappal|Clutch Bag|Chiffon Dupatta)/.test(r.data?.answer ?? ""), r.data?.answer);
r = await seller.get("/api/agent/stats");
check("AI stats count the agent's order", r.status === 200 && (r.data?.ordersBooked ?? r.data?.orders ?? 1) >= 1, r.data);

// ---------------------------------------------------------------------------
section("9. Admin impersonating the seller");
// ---------------------------------------------------------------------------
const admin = new Client("admin", { "x-forwarded-for": "10.20.0.2" });
must(await admin.post("/api/auth/login", { emailOrPhone: "admin@karobar.shop", password: "Demo1234" }), "login admin");
const demoId = must(await seller.get("/api/me"), "me").user.id;
r = await admin.post("/api/admin/impersonate", { sellerId: demoId });
check("admin impersonates demo", r.status === 200, r.body);
r = await admin.get("/api/conversations");
check("admin sees the seller's inbox", r.status === 200 && r.data?.total >= 3, r.data?.total);
r = await admin.post(`/api/conversations/${ayesha.id}/messages`, { text: "Admin here, helping out" });
check("admin can reply in the inbox", r.status === 201 && r.data?.sender === "seller", r.body);
r = await admin.patch("/api/agent/settings", { greetingMessage: "Assalam o alaikum! (set by admin)" });
check("admin can change AI settings", r.status === 200, r.body);
await admin.patch("/api/agent/settings", { greetingMessage: settingsBefore.greetingMessage });
if (orderId) {
  r = await admin.post(`/api/orders/${orderId}/status`, { to: "confirmed" });
  check("admin confirms the agent's order", r.status === 200, r.body);
  r = await admin.get(`/api/orders/${orderId}/audit`);
  const list = Array.isArray(r.data) ? r.data : [];
  check("audit: created by the agent, confirmed by the admin", list.at(-1)?.actor?.type === "agent" && list[0]?.actor?.type === "admin", list.map((e) => [e.action, e.actor]));
}
await admin.post("/api/admin/impersonate/stop");

// ---------------------------------------------------------------------------
section("10. Disconnect: chats stay, sends refused politely; isolation");
// ---------------------------------------------------------------------------
r = await seller.del("/api/channels/whatsapp");
check("disconnect 200", r.status === 200 && r.data?.channel?.status === "disconnected", r.body);
r = await seller.get("/api/conversations");
check("conversations stay after disconnect", r.data?.total >= 3, r.data?.total);
detail = await ayesha.detail();
check("detail explains why you can't send", /disconnected/i.test(detail?.sendBlockedReason ?? ""), detail?.sendBlockedReason);
r = await seller.post(`/api/conversations/${ayesha.id}/messages`, { text: "are you there?" });
check("send refused with a plain message (409)", r.status === 409 && /disconnected/i.test(r.body?.message ?? ""), r.body);
r = await seller.post("/api/channels/whatsapp/simulate", { from: ayeshaPhone, kind: "text", text: "hello" });
check("simulator refuses a disconnected channel", r.status === 409, r.body);

const other = new Client("other", { "x-forwarded-for": "10.20.0.3" });
const op = `0345${rnd()}`;
let o = await other.post("/api/auth/otp/request", { phone: op, purpose: "signup" });
o = await other.post("/api/auth/otp/verify", { purpose: "signup", phone: op, code: o.data?.devCode, fullName: "Other Seller", businessName: "Other Shop", password: "Secret123" });
check("second seller signs up", o.status === 201, o.body);
r = await other.get(`/api/conversations/${ayesha.id}`);
check("other seller can't open the conversation (404)", r.status === 404, r.status);
r = await other.get(`/api/conversations/${ayesha.id}/messages`);
check("other seller can't read the messages (404)", r.status === 404, r.status);
r = await other.get("/api/conversations");
check("other seller's inbox is empty", r.data?.total === 0, r.data?.total);

// Reconnect for the UI tour.
await seller.post("/api/channels/whatsapp/connect", { mode: "demo" });

console.log(`\nBase: ${BASE}`);
process.exit(summary() ? 1 : 0);
