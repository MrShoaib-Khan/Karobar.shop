/**
 * Phase 2 end to end, without mocking the agent: webhook / simulator → inbound pipeline → the real
 * engine (demo model, no AI key) → replies sent through the channel adapter → inbox APIs.
 * Meta's Graph API is the only thing stubbed (fetch).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as connect } from "@/app/(backend)/api/channels/[type]/connect/route";
import { DELETE as disconnect, PATCH as patchChannel } from "@/app/(backend)/api/channels/[type]/route";
import { POST as simulate } from "@/app/(backend)/api/channels/[type]/simulate/route";
import { POST as reply } from "@/app/(backend)/api/conversations/[id]/messages/route";
import { GET as getConversation, PATCH as patchConversation } from "@/app/(backend)/api/conversations/[id]/route";
import { GET as summary } from "@/app/(backend)/api/conversations/summary/route";
import { POST as waWebhook } from "@/app/(backend)/api/webhooks/whatsapp/route";
import { AgentSettings } from "@/models/AgentSettings";
import { Category } from "@/models/Category";
import Conversation from "@/models/Conversation";
import Message from "@/models/Message";
import { Notification } from "@/models/Notification";
import { Order } from "@/models/Order";
import { Product } from "@/models/Product";
import * as engine from "@/lib/agent/engine";
import { retryDueMessages } from "@/services/channels/outbound";
import { makeProduct } from "@/services/orders/test-fixtures";
import { createChannel, sendCalls, signedWebhook, stubGraphFetch, stubMetaEnv, waTextPayload } from "@/test/channels-fixtures";
import { callRoute, createTestAdmin, createTestSeller, impersonationCookie, makeRequest } from "@/test/helpers";

vi.mock("@/lib/agent/engine", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/agent/engine")>();
  return { ...real, processInboundMessage: vi.fn(real.processInboundMessage) };
});

const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const OPEN = Object.fromEntries(WEEK.map((d) => [d, { open: "00:00", close: "00:00", closed: false }]));
const CLOSED = Object.fromEntries(WEEK.map((d) => [d, { open: "09:00", close: "21:00", closed: true }]));
const WA = { type: "whatsapp" };

beforeEach(() => {
  vi.mocked(engine.processInboundMessage).mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function demoSeller(hours = OPEN) {
  const seller = await createTestSeller({ businessName: "Hina Lawn House", businessProfile: { operatingHours: hours, timezone: "Asia/Karachi" } as never });
  const res = await callRoute(connect, makeRequest("/api/channels/whatsapp/connect", { method: "POST", cookie: seller.cookie, body: { mode: "demo" } }), WA);
  expect(res.status).toBe(200);
  return seller;
}

/** The customer side of the simulator, returning the texts the agent sent back for each message. */
function customer(cookie: string, from: string) {
  let conversationId = "";
  const seen = new Set<string>();
  return {
    get id() {
      return conversationId;
    },
    async say(text: string | null, kind: "text" | "voice" | "location" = "text") {
      const res = await callRoute(simulate, makeRequest("/api/channels/whatsapp/simulate", { method: "POST", cookie, body: { from, kind, ...(text ? { text } : {}) } }), WA);
      expect(res.status).toBe(201);
      conversationId = res.body.data.conversationId;
      const out = await Message.find({ conversationId, direction: "outbound" }).sort({ createdAt: 1, _id: 1 }).lean();
      const fresh = out.filter((m) => !seen.has(m._id.toString()));
      fresh.forEach((m) => seen.add(m._id.toString()));
      return { agentCalled: res.body.data.agentCalled as boolean, text: fresh.map((m) => m.text ?? "").join("\n"), messages: fresh };
    },
  };
}

const detail = async (cookie: string, id: string) => (await callRoute(getConversation, makeRequest(`/api/conversations/${id}`, { cookie }), { id })).body.data;

describe("Phase 2 flow: demo channel + real agent", () => {
  it("greets, quotes from the DB, suggests alternatives, books an order after YES and looks it up", async () => {
    const { user, cookie } = await demoSeller();
    const cat = await Category.create({ sellerId: user._id, name: "Lawn", slug: "lawn" });
    const lawn = await makeProduct(user._id, { name: "Printed Lawn 2pc", price: 2800, stockQuantity: 10, categoryId: cat._id });
    await makeProduct(user._id, { name: "Chiffon Lawn Dupatta", price: 1200, stockQuantity: 0, categoryId: cat._id });
    const c = customer(cookie, "0300 1234567");

    const hi = await c.say("salam");
    expect(hi.agentCalled).toBe(true);
    expect(hi.messages).toHaveLength(1);
    expect(hi.messages[0]).toMatchObject({ sender: "agent", status: "sent" });

    // The pipeline passes the stored inbound message id and keeps the engine's meta on the reply.
    const call = vi.mocked(engine.processInboundMessage).mock.calls[0][0];
    const inbound = await Message.findOne({ conversationId: c.id, direction: "inbound" }).lean();
    expect(String(call.messageId)).toBe(inbound!._id.toString());
    expect(hi.messages[0].agentMeta).toMatchObject({ engine: "karobar-agent/1", path: "greeting" });

    const price = await c.say("ye kitne ka hai Printed Lawn 2pc");
    expect(price.text).toContain("Printed Lawn 2pc — Rs 2,800");
    expect(price.text).toMatch(/hamare paas/); // Roman Urdu
    expect(price.messages[0].agentMeta).toMatchObject({ path: "model", demo: true, toolCalls: [expect.objectContaining({ name: "searchProducts" })] });

    const oos = await c.say("Chiffon Lawn Dupatta");
    expect(oos.text).toMatch(/stock khatam|stock mein nahi|out of stock/);
    expect(oos.text).toContain("Printed Lawn 2pc");

    const quote = await c.say("Product: Printed Lawn 2pc x2\nNaam: Ayesha Khan\nAddress: House 12, Street 4, Gulberg III\nCity: Lahore");
    expect(quote.text).toContain("Rs 5,600");
    expect(await Order.countDocuments({ sellerId: user._id })).toBe(0);

    const placed = await c.say("haan");
    expect(placed.text).toMatch(/KRB-1001/);
    const order = await Order.findOne({ sellerId: user._id }).lean();
    expect(order).toMatchObject({ channel: "whatsapp", total: 5600, createdBy: { type: "agent" }, stockReserved: true });
    expect(order!.conversationId!.toString()).toBe(c.id);
    expect((await Product.findById(lawn._id).lean())!.stockQuantity).toBe(8);
    const d = await detail(cookie, c.id);
    expect(d.conversation.orderIds).toEqual([order!._id.toString()]);
    expect(d.orders.map((o: { orderNumber: string }) => o.orderNumber)).toEqual(["KRB-1001"]);

    expect((await c.say("mera order kahan hai?")).text).toContain("KRB-1001");
    expect((await c.say(null, "voice")).text).toMatch(/type|likh/i);
    await c.say(null, "location");
    expect((await Conversation.findById(c.id).lean())!.addressHint).toMatchObject({ lat: 31.5204, lng: 74.3587 });
  });

  it("handoff → needs reply → seller answers → hand back → AI off → disconnect", async () => {
    const { user, cookie } = await demoSeller();
    await makeProduct(user._id, { name: "Printed Lawn 2pc", price: 2800 });
    const c = customer(cookie, "0300 7654321");
    await c.say("salam");

    const human = await c.say("mujhe insaan se baat karni hai");
    expect(human.messages).toHaveLength(1);
    let d = await detail(cookie, c.id);
    expect(d.conversation).toMatchObject({ handoff: true, handoffReason: "human_request", needsReply: true });
    // The seller is told once, with a link to the chats that need a reply.
    const notes = await Notification.find({ sellerId: user._id, type: "handoff" }).lean();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ link: "/dashboard/inbox?filter=attention", data: { conversationId: c.id, reason: "human_request" } });
    expect(notes[0].title).toMatch(/needs a reply on WhatsApp/);
    expect(notes[0].body).toContain("insaan se baat");
    expect((await callRoute(summary, makeRequest("/api/conversations/summary", { cookie }))).body.data).toMatchObject({ needsAttention: 1, takenOver: 1 });

    expect((await c.say("hello?")).agentCalled).toBe(false);
    expect(await Notification.countDocuments({ sellerId: user._id, type: "handoff" })).toBe(1);
    const sent = await callRoute(reply, makeRequest(`/api/conversations/${c.id}/messages`, { method: "POST", cookie, body: { text: "Ji, main Hina. Bataiye?" } }), { id: c.id });
    expect(sent.body.data).toMatchObject({ status: "sent", sender: "seller" });
    d = await detail(cookie, c.id);
    expect(d.conversation).toMatchObject({ handoff: true, needsReply: false });

    await callRoute(patchConversation, makeRequest(`/api/conversations/${c.id}`, { method: "PATCH", cookie, body: { handoff: false } }), { id: c.id });
    const back = await c.say("Printed Lawn 2pc");
    expect(back.agentCalled).toBe(true);
    expect(back.text).toContain("Rs 2,800");

    await callRoute(patchChannel, makeRequest("/api/channels/whatsapp", { method: "PATCH", cookie, body: { agentEnabled: false } }), WA);
    const off = await c.say("price?");
    expect(off).toMatchObject({ agentCalled: false, text: "" });
    expect((await detail(cookie, c.id)).channel.agentEnabled).toBe(false);

    await callRoute(disconnect, makeRequest("/api/channels/whatsapp", { method: "DELETE", cookie }), WA);
    expect(await Conversation.countDocuments({ sellerId: user._id })).toBe(1);
    d = await detail(cookie, c.id);
    expect(d.sendBlockedReason).toMatch(/disconnected/i);
    const refused = await callRoute(reply, makeRequest(`/api/conversations/${c.id}/messages`, { method: "POST", cookie, body: { text: "hello" } }), { id: c.id });
    expect(refused.status).toBe(409);
    expect(refused.body.message).toMatch(/WhatsApp is disconnected/);
  });

  it("master switch off: no AI replies, chats go to the seller with a plain reason", async () => {
    const { user, cookie } = await demoSeller();
    await AgentSettings.create({ sellerId: user._id, enabled: false });
    const c = customer(cookie, "0300 1110000");
    expect((await c.say("salam")).text).toBe("");
    const d = await detail(cookie, c.id);
    expect(d).toMatchObject({ aiAgentOn: false, conversation: { handoff: true, handoffReason: "agent_disabled", needsReply: true } });
  });

  it("closed hours: the closed message once, no order", async () => {
    const { user, cookie } = await demoSeller(CLOSED);
    await makeProduct(user._id, { name: "Printed Lawn 2pc", price: 2800 });
    const settings = await AgentSettings.findOneAndUpdate({ sellerId: user._id }, { $setOnInsert: { sellerId: user._id } }, { upsert: true, returnDocument: "after" }).lean();
    const c = customer(cookie, "0300 2220000");
    expect((await c.say("Printed Lawn 2pc kitne ka hai")).text).toContain(settings!.closedMessage);
    const form = await c.say("Product: Printed Lawn 2pc\nNaam: Night Owl\nAddress: House 1, Street 2\nCity: Lahore");
    expect(form.text).not.toContain(settings!.closedMessage);
    expect(form.text).not.toMatch(/Tell the customer/);
    expect(await Order.countDocuments({ sellerId: user._id })).toBe(0);
    expect((await detail(cookie, c.id)).conversation).toMatchObject({ handoff: true, handoffReason: "order_while_closed" });
  });

  it("spam: over the per-minute limit the agent goes silent and hands off once", { timeout: 90_000 }, async () => {
    const { user, cookie } = await demoSeller();
    await AgentSettings.create({ sellerId: user._id, spamLimits: { perMinute: 4, perDay: 200 } });
    const intoMinute = Date.now() % 60_000;
    if (intoMinute > 45_000) await new Promise((r) => setTimeout(r, 60_000 - intoMinute + 50)); // fixed one-minute windows
    const c = customer(cookie, "0300 3330000");
    for (let i = 0; i < 8; i++) await c.say(`hello ${i}`);
    const d = await detail(cookie, c.id);
    expect(d.conversation).toMatchObject({ handoff: true, handoffReason: "spam_limit" });
    expect(await Message.countDocuments({ conversationId: c.id, direction: "inbound" })).toBe(8);
    expect(await Message.countDocuments({ conversationId: c.id, sender: "agent" })).toBeLessThanOrEqual(5);
  });

  it("a #flaky send fails once, then the retry cron delivers it", async () => {
    const { cookie } = await demoSeller();
    const c = customer(cookie, "0300 4440000");
    await c.say("salam");
    const first = await callRoute(reply, makeRequest(`/api/conversations/${c.id}/messages`, { method: "POST", cookie, body: { text: "Parcel kal niklega #flaky" } }), { id: c.id });
    expect(first.body.data).toMatchObject({ status: "failed", attempts: 1 });
    expect((await retryDueMessages(new Date())).processed).toBe(0); // backoff not over
    const later = await retryDueMessages(new Date(Date.now() + 31_000));
    expect(later).toMatchObject({ processed: 1, sent: 1 });
    expect(await Message.findById(first.body.data.id).lean()).toMatchObject({ status: "sent", attempts: 2 });
  });

  it("an admin viewing the store can use the inbox", async () => {
    const { user, cookie } = await demoSeller();
    const c = customer(cookie, "0300 5550000");
    await c.say("mujhe insaan se baat karni hai");
    const admin = await createTestAdmin();
    const asAdmin = await impersonationCookie(admin.user._id.toString(), user._id.toString());
    const res = await callRoute(reply, makeRequest(`/api/conversations/${c.id}/messages`, { method: "POST", cookie: asAdmin, body: { text: "Support here" } }), { id: c.id });
    expect(res.status).toBe(201);
    expect((await detail(asAdmin, c.id)).conversation.needsReply).toBe(false);
  });
});

describe("Phase 2 flow: signed Meta webhook + real agent", () => {
  it("answers through the Graph API and stores the engine meta", async () => {
    stubMetaEnv();
    const fetchMock = stubGraphFetch();
    const { user } = await createTestSeller({ businessProfile: { operatingHours: OPEN, timezone: "Asia/Karachi" } as never });
    const channel = await createChannel(user._id, { provider: "meta" });
    await makeProduct(user._id, { name: "Khaddar Shawl", price: 2200 });

    const res = await callRoute(waWebhook, signedWebhook("/api/webhooks/whatsapp", waTextPayload(channel.externalAccountId!, { from: "923001234567", text: "Khaddar Shawl price?" })));
    expect(res.status).toBe(200);
    const sends = sendCalls(fetchMock);
    expect(sends.map((s) => s.text?.body).join("\n")).toContain("Khaddar Shawl — Rs 2,200");
    const out = await Message.find({ sellerId: user._id, direction: "outbound" }).lean();
    expect(out.length).toBeGreaterThan(0);
    expect(out.every((m) => m.status === "sent" && m.externalId?.startsWith("wamid.") && (m.agentMeta as { engine?: string })?.engine === "karobar-agent/1")).toBe(true);

    const bad = await callRoute(waWebhook, signedWebhook("/api/webhooks/whatsapp", waTextPayload(channel.externalAccountId!), { signature: "sha256=" + "0".repeat(64) }));
    expect(bad.status).toBe(401);
  });
});
