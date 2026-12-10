import { afterEach, describe, expect, it, vi } from "vitest";

import { GET as getMessages, POST as reply } from "@/app/(backend)/api/conversations/[id]/messages/route";
import { POST as retry } from "@/app/(backend)/api/conversations/[id]/messages/[messageId]/retry/route";
import { POST as markRead } from "@/app/(backend)/api/conversations/[id]/read/route";
import { GET as getConversation, PATCH as patchConversation } from "@/app/(backend)/api/conversations/[id]/route";
import { GET as listConversations } from "@/app/(backend)/api/conversations/route";
import { GET as summary } from "@/app/(backend)/api/conversations/summary/route";
import Conversation from "@/models/Conversation";
import Message from "@/models/Message";
import { createChannel, createConversation } from "@/test/channels-fixtures";
import { callRoute, createTestSeller, makeRequest } from "@/test/helpers";

vi.mock("@/lib/agent/engine", () => ({ processInboundMessage: vi.fn(async () => ({ replies: [], handoff: false })) }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const HOUR = 60 * 60 * 1000;
const call = (handler: Parameters<typeof callRoute>[0], url: string, cookie: string, params: Record<string, string> = {}, body?: unknown, method?: string, searchParams?: Record<string, string>) =>
  callRoute(handler, makeRequest(url, { method: method ?? (body === undefined ? "GET" : "POST"), body, cookie, searchParams }), params);

async function seededSeller() {
  const seller = await createTestSeller();
  await createChannel(seller.user._id, { provider: "mock" });
  await createChannel(seller.user._id, { type: "instagram", provider: "mock" });
  const t = Date.now();
  const ayesha = await createConversation(seller.user._id, { customerName: "Ayesha", unreadCount: 2, lastMessageAt: new Date(t - 1000), lastMessagePreview: "Lawn suit?" });
  const bilal = await createConversation(seller.user._id, { customerHandle: "+923331112222", customerName: "Bilal", handoff: true, handoffReason: "customer_asked", lastMessageAt: new Date(t - 2000) });
  const sana = await createConversation(seller.user._id, { channelType: "instagram", customerHandle: "IGSID55", customerName: "sana.styles", lastMessageAt: new Date(t - 3000) });
  return { ...seller, ayesha, bilal, sana };
}

describe("conversations API", () => {
  it("lists with search and filters, newest first, with counts", async () => {
    const { cookie, ayesha, bilal, sana } = await seededSeller();
    const all = await call(listConversations, "/api/conversations", cookie);
    expect(all.status).toBe(200);
    expect(all.body.data.items.map((c: { id: string }) => c.id)).toEqual([ayesha.id, bilal.id, sana.id]);
    expect(all.body.data.counts).toEqual({ all: 3, attention: 1, unread: 1 });

    const ig = await call(listConversations, "/api/conversations", cookie, {}, undefined, "GET", { channel: "instagram" });
    expect(ig.body.data.items.map((c: { id: string }) => c.id)).toEqual([sana.id]);
    const attention = await call(listConversations, "/api/conversations", cookie, {}, undefined, "GET", { filter: "attention" });
    expect(attention.body.data.items.map((c: { id: string }) => c.id)).toEqual([bilal.id]);
    const unread = await call(listConversations, "/api/conversations", cookie, {}, undefined, "GET", { filter: "unread" });
    expect(unread.body.data.items.map((c: { id: string }) => c.id)).toEqual([ayesha.id]);
    const byPhone = await call(listConversations, "/api/conversations", cookie, {}, undefined, "GET", { search: "0333 1112222" });
    expect(byPhone.body.data.items.map((c: { id: string }) => c.id)).toEqual([bilal.id]);
    const byName = await call(listConversations, "/api/conversations", cookie, {}, undefined, "GET", { search: "ayes" });
    expect(byName.body.data.items).toHaveLength(1);
  });

  it("isolates sellers", async () => {
    const a = await seededSeller();
    const b = await createTestSeller();
    expect((await call(listConversations, "/api/conversations", b.cookie)).body.data.total).toBe(0);
    const params = { id: a.ayesha.id };
    expect((await call(getConversation, `/api/conversations/${a.ayesha.id}`, b.cookie, params)).status).toBe(404);
    expect((await call(getMessages, `/api/conversations/${a.ayesha.id}/messages`, b.cookie, params)).status).toBe(404);
    expect((await call(reply, `/api/conversations/${a.ayesha.id}/messages`, b.cookie, params, { text: "hi" })).status).toBe(404);
    expect((await call(patchConversation, `/api/conversations/${a.ayesha.id}`, b.cookie, params, { handoff: true }, "PATCH")).status).toBe(404);
    expect((await call(markRead, `/api/conversations/${a.ayesha.id}/read`, b.cookie, params, {})).status).toBe(404);
    expect((await call(summary, "/api/conversations/summary", b.cookie)).body.data).toEqual({ unread: 0, needsAttention: 0, badge: 0, takenOver: 0 });
    expect(await Message.countDocuments({ conversationId: a.ayesha._id })).toBe(0);
  });

  it("seller reply is sent, takes the chat over and clears unread", async () => {
    const { cookie, user, ayesha } = await seededSeller();
    const res = await call(reply, `/api/conversations/${ayesha.id}/messages`, cookie, { id: ayesha.id }, { text: "Ji, available hai" });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ direction: "outbound", sender: "seller", status: "sent", text: "Ji, available hai" });
    const stored = await Message.findById(res.body.data.id).lean();
    expect(stored?.senderUserId?.toString()).toBe(user._id.toString());
    expect(await Conversation.findById(ayesha._id).lean()).toMatchObject({ handoff: true, handoffReason: "seller_replied", unreadCount: 0, lastMessagePreview: "Ji, available hai" });

    const thread = await call(getMessages, `/api/conversations/${ayesha.id}/messages`, cookie, { id: ayesha.id });
    expect(thread.body.data.items).toHaveLength(1);
    expect(thread.body.data.nextBefore).toBeNull();
  });

  it("WhatsApp 24-hour window: text refused outside it, templates allowed", async () => {
    const { cookie, user } = await seededSeller();
    const old = await createConversation(user._id, { customerHandle: "+923214445555", lastInboundAt: new Date(Date.now() - 30 * HOUR) });
    const params = { id: old.id };

    const detail = await call(getConversation, `/api/conversations/${old.id}`, cookie, params);
    expect(detail.body.data).toMatchObject({ canReplyFreely: false, windowClosesAt: null, sendBlockedReason: null });

    const text = await call(reply, `/api/conversations/${old.id}/messages`, cookie, params, { text: "Hello again" });
    expect(text.status).toBe(422);
    expect(text.body.code).toBe("WINDOW_CLOSED");

    const tpl = await call(reply, `/api/conversations/${old.id}/messages`, cookie, params, { template: { name: "order_update", language: "en", params: ["KRB-1001"] } });
    expect(tpl.status).toBe(201);
    expect(tpl.body.data).toMatchObject({ type: "template", status: "sent", template: { name: "order_update", params: ["KRB-1001"] } });

    const fresh = await createConversation(user._id, { customerHandle: "+923215556666", lastInboundAt: new Date(Date.now() - 2 * HOUR) });
    const freshDetail = await call(getConversation, `/api/conversations/${fresh.id}`, cookie, { id: fresh.id });
    expect(freshDetail.body.data.canReplyFreely).toBe(true);
    expect(new Date(freshDetail.body.data.windowClosesAt).getTime()).toBeGreaterThan(Date.now() + 21 * HOUR);
  });

  it("templates are refused on Instagram, empty messages are refused", async () => {
    const { cookie, sana, ayesha } = await seededSeller();
    const tpl = await call(reply, `/api/conversations/${sana.id}/messages`, cookie, { id: sana.id }, { template: { name: "x", language: "en", params: [] } });
    expect(tpl.status).toBe(400);
    const empty = await call(reply, `/api/conversations/${ayesha.id}/messages`, cookie, { id: ayesha.id }, { text: "   " });
    expect(empty.status).toBe(400);
    expect(empty.body.errors.text).toBeDefined();
  });

  it("take over and hand back to the AI", async () => {
    const { cookie, ayesha } = await seededSeller();
    const params = { id: ayesha.id };
    const take = await call(patchConversation, `/api/conversations/${ayesha.id}`, cookie, params, { handoff: true }, "PATCH");
    expect(take.body.data.conversation).toMatchObject({ handoff: true, handoffReason: "seller_took_over" });
    const back = await call(patchConversation, `/api/conversations/${ayesha.id}`, cookie, params, { handoff: false }, "PATCH");
    expect(back.body.data.conversation).toMatchObject({ handoff: false, handoffReason: null });
    const close = await call(patchConversation, `/api/conversations/${ayesha.id}`, cookie, params, { status: "closed" }, "PATCH");
    expect(close.body.data.conversation.status).toBe("closed");
    expect((await call(patchConversation, `/api/conversations/${ayesha.id}`, cookie, params, {}, "PATCH")).status).toBe(400);
  });

  it("mark read and the sidebar summary", async () => {
    const { cookie, ayesha } = await seededSeller();
    expect((await call(summary, "/api/conversations/summary", cookie)).body.data).toEqual({ unread: 1, needsAttention: 1, badge: 2, takenOver: 1 });
    await call(markRead, `/api/conversations/${ayesha.id}/read`, cookie, { id: ayesha.id }, {});
    expect((await call(summary, "/api/conversations/summary", cookie)).body.data).toEqual({ unread: 0, needsAttention: 1, badge: 1, takenOver: 1 });
  });

  it("a handed-off chat stops needing a reply once the seller answers, until the customer writes again", async () => {
    const { cookie, bilal } = await seededSeller();
    const params = { id: bilal.id };
    const before = await call(getConversation, `/api/conversations/${bilal.id}`, cookie, params);
    expect(before.body.data.conversation).toMatchObject({ handoff: true, needsReply: true });
    expect(before.body.data.aiAgentOn).toBe(true);

    expect((await call(reply, `/api/conversations/${bilal.id}/messages`, cookie, params, { text: "Ji, bataiye" })).status).toBe(201);
    const after = await call(getConversation, `/api/conversations/${bilal.id}`, cookie, params);
    expect(after.body.data.conversation).toMatchObject({ handoff: true, needsReply: false });
    expect((await call(summary, "/api/conversations/summary", cookie)).body.data).toMatchObject({ needsAttention: 0, takenOver: 1 });
    const list = await call(listConversations, "/api/conversations", cookie, {}, undefined, "GET", { filter: "attention" });
    expect(list.body.data.items).toHaveLength(0);

    // The customer writes again → back under "Needs reply".
    await Conversation.updateOne({ _id: bilal._id }, { $set: { lastInboundAt: new Date(Date.now() + 1000) } });
    expect((await call(summary, "/api/conversations/summary", cookie)).body.data).toMatchObject({ needsAttention: 1, badge: 2 }); // + Ayesha (unread)
    expect((await call(listConversations, "/api/conversations", cookie)).body.data.counts.attention).toBe(1);
  });

  it("retry a failed message by hand", async () => {
    const { cookie, ayesha } = await seededSeller();
    const params = { id: ayesha.id };
    const failed = await call(reply, `/api/conversations/${ayesha.id}/messages`, cookie, params, { text: "Confirm #fail" });
    expect(failed.status).toBe(201);
    expect(failed.body.data).toMatchObject({ status: "failed", attempts: 1 });
    await Message.updateOne({ _id: failed.body.data.id }, { $set: { text: "Confirm" } }); // "network" recovers
    const ok = await call(retry, "/api/x", cookie, { ...params, messageId: failed.body.data.id }, {});
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ status: "sent", attempts: 2 });
    expect((await call(retry, "/api/x", cookie, { ...params, messageId: failed.body.data.id }, {})).status).toBe(404);
  });

  it("pages older messages", async () => {
    const { cookie, user, ayesha } = await seededSeller();
    const base = Date.now() - 10_000;
    await Message.insertMany(
      Array.from({ length: 5 }, (_, i) => ({ sellerId: user._id, conversationId: ayesha._id, direction: "inbound", sender: "customer", text: `m${i}`, status: "received", createdAt: new Date(base + i * 1000) }))
    );
    const params = { id: ayesha.id };
    const first = await call(getMessages, "/api/x", cookie, params, undefined, "GET", { limit: "3" });
    expect(first.body.data.items.map((m: { text: string }) => m.text)).toEqual(["m2", "m3", "m4"]);
    const older = await call(getMessages, "/api/x", cookie, params, undefined, "GET", { limit: "3", before: first.body.data.nextBefore });
    expect(older.body.data.items.map((m: { text: string }) => m.text)).toEqual(["m0", "m1"]);
    expect(older.body.data.nextBefore).toBeNull();
  });
});
