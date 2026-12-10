import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as cronGetRetry, POST as cronRetry } from "@/app/(backend)/api/cron/channels/retry/route";
import { DELETE as disconnect, GET as getChannel, PATCH as patchChannel } from "@/app/(backend)/api/channels/[type]/route";
import { POST as connect } from "@/app/(backend)/api/channels/[type]/connect/route";
import { POST as simulate } from "@/app/(backend)/api/channels/[type]/simulate/route";
import { POST as testConn } from "@/app/(backend)/api/channels/[type]/test/route";
import { POST as testMessage } from "@/app/(backend)/api/channels/[type]/test-message/route";
import { GET as listChannels } from "@/app/(backend)/api/channels/route";
import { POST as reply } from "@/app/(backend)/api/conversations/[id]/messages/route";
import { INSTAGRAM_CALLS_PER_HOUR } from "@/constants/channels";
import { processInboundMessage } from "@/lib/agent/engine";
import { decrypt } from "@/lib/crypto";
import { RateLimitBucket } from "@/lib/rate-limit";
import Channel from "@/models/Channel";
import Conversation from "@/models/Conversation";
import Message from "@/models/Message";
import { Notification } from "@/models/Notification";
import { MAX_SEND_ATTEMPTS, retryDelayMs, retryDueMessages, sendOutbound } from "@/services/channels/outbound";
import { createChannel, createConversation, sendCalls, stubGraphFetch, stubMetaEnv } from "@/test/channels-fixtures";
import { callRoute, createTestSeller, makeRequest } from "@/test/helpers";

vi.mock("@/lib/agent/engine", () => ({ processInboundMessage: vi.fn() }));
const engine = vi.mocked(processInboundMessage);

beforeEach(() => {
  engine.mockReset();
  engine.mockResolvedValue({ replies: [], handoff: false });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const call = (handler: Parameters<typeof callRoute>[0], url: string, cookie: string, params: Record<string, string>, body?: unknown, method?: string) =>
  callRoute(handler, makeRequest(url, { method: method ?? (body === undefined ? "GET" : "POST"), body, cookie }), params);

const WA = { type: "whatsapp" };
const IG = { type: "instagram" };
const TOKEN = "EAAG-super-secret-token-1234567890";

describe("channels API", () => {
  it("lists both channels as not connected for a new seller", async () => {
    const { cookie } = await createTestSeller();
    const res = await call(listChannels, "/api/channels", cookie, {});
    expect(res.status).toBe(200);
    expect(res.body.data.channels.map((c: { type: string; status: string }) => [c.type, c.status])).toEqual([
      ["whatsapp", "disconnected"],
      ["instagram", "disconnected"],
    ]);
    expect(res.body.data.setup).toMatchObject({ metaConfigured: false, verifyToken: null, simulatorEnabled: true });
    expect(res.body.data.setup.webhookUrls.whatsapp).toMatch(/\/api\/webhooks\/whatsapp$/);
  });

  it("requires a session and rejects unknown channel types", async () => {
    expect((await callRoute(listChannels, makeRequest("/api/channels"))).status).toBe(401);
    const { cookie } = await createTestSeller();
    expect((await call(getChannel, "/api/channels/telegram", cookie, { type: "telegram" })).status).toBe(404);
  });

  it("connects in demo mode, toggles the agent and sends a test message", async () => {
    const { cookie, user } = await createTestSeller();
    const res = await call(connect, "/api/channels/whatsapp/connect", cookie, WA, { mode: "demo" });
    expect(res.status).toBe(200);
    expect(res.body.data.channel).toMatchObject({ status: "connected", provider: "mock", isDemo: true, agentEnabled: true });

    const off = await call(patchChannel, "/api/channels/whatsapp", cookie, WA, { agentEnabled: false }, "PATCH");
    expect(off.body.data.agentEnabled).toBe(false);

    const sent = await call(testMessage, "/api/channels/whatsapp/test-message", cookie, WA, { to: "0300 1234567" });
    expect(sent.status).toBe(200);
    expect(sent.body.data.message).toMatchObject({ type: "template", status: "sent", template: { name: "hello_world" } });
    const conv = await Conversation.findById(sent.body.data.conversationId).lean();
    expect(conv).toMatchObject({ customerHandle: "+923001234567" });
    expect(conv?.sellerId.toString()).toBe(user._id.toString());

    const bad = await call(testMessage, "/api/channels/whatsapp/test-message", cookie, WA, { to: "123" });
    expect(bad.status).toBe(400);
    expect(bad.body.errors.to).toBeDefined();
  });

  it("refuses real connections until Meta is configured", async () => {
    const { cookie } = await createTestSeller();
    const res = await call(connect, "/api/channels/whatsapp/connect", cookie, WA, { mode: "meta", accountId: "106540352242922", businessAccountId: "102290129340398", accessToken: TOKEN });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("META_NOT_CONFIGURED");
  });

  it("validates the connect form", async () => {
    stubMetaEnv();
    const { cookie } = await createTestSeller();
    const res = await call(connect, "/api/channels/whatsapp/connect", cookie, WA, { mode: "meta", accountId: "abc", accessToken: "short" });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.errors)).toEqual(expect.arrayContaining(["accountId", "businessAccountId", "accessToken"]));
  });

  it("connects with Meta credentials, stores the token encrypted and never returns it", async () => {
    stubMetaEnv();
    const fetchMock = stubGraphFetch();
    const { cookie, user } = await createTestSeller();
    const res = await call(connect, "/api/channels/whatsapp/connect", cookie, WA, { mode: "meta", accountId: "106540352242922", businessAccountId: "102290129340398", accessToken: TOKEN });
    expect(res.status).toBe(200);
    expect(res.body.data.channel).toMatchObject({ status: "connected", provider: "meta", displayName: "+92 300 0000000", hasToken: true, externalAccountId: "106540352242922" });
    expect(String(fetchMock.mock.calls[0][0])).toContain("/106540352242922?fields=");

    for (const r of [res, await call(listChannels, "/api/channels", cookie, {}), await call(getChannel, "/api/channels/whatsapp", cookie, WA)]) {
      expect(JSON.stringify(r.body)).not.toContain(TOKEN);
      expect(JSON.stringify(r.body)).not.toContain("accessToken");
    }
    const stored = await Channel.findOne({ sellerId: user._id, type: "whatsapp" }).select("+accessTokenEncrypted").lean();
    expect(stored?.accessTokenEncrypted).not.toContain(TOKEN);
    expect(decrypt(stored!.accessTokenEncrypted!)).toBe(TOKEN);
    expect(JSON.stringify(await Channel.findOne({ sellerId: user._id }).lean())).not.toContain("accessTokenEncrypted");

    // The same number can't be connected by another store.
    const other = await createTestSeller();
    const dup = await call(connect, "/api/channels/whatsapp/connect", other.cookie, WA, { mode: "meta", accountId: "106540352242922", businessAccountId: "1", accessToken: TOKEN });
    expect(dup.status).toBe(400); // businessAccountId "1" is too short
    const dup2 = await call(connect, "/api/channels/whatsapp/connect", other.cookie, WA, { mode: "meta", accountId: "106540352242922", businessAccountId: "102290129340398", accessToken: TOKEN });
    expect(dup2.status).toBe(409);
    expect(dup2.body.code).toBe("ACCOUNT_IN_USE");
  });

  it("shows an error status when the credentials don't work", async () => {
    stubMetaEnv();
    stubGraphFetch(() => ({ status: 401, json: { error: { message: "Error validating access token", code: 190 } } }));
    const { cookie } = await createTestSeller();
    const res = await call(connect, "/api/channels/instagram/connect", cookie, IG, { mode: "meta", accountId: "17841400000000000", accessToken: TOKEN });
    expect(res.body.data.channel.status).toBe("error");
    expect(res.body.data.channel.lastError.message).toMatch(/access token/);
    expect(res.body.data.test.ok).toBe(false);

    stubGraphFetch();
    const fixed = await call(testConn, "/api/channels/instagram/test", cookie, IG, {});
    expect(fixed.body.data.channel).toMatchObject({ status: "connected", lastError: null, displayName: "@shop" });
  });

  it("keeps channels isolated between sellers", async () => {
    const a = await createTestSeller();
    const b = await createTestSeller();
    await call(connect, "/api/channels/whatsapp/connect", a.cookie, WA, { mode: "demo" });
    const seenByB = await call(getChannel, "/api/channels/whatsapp", b.cookie, WA);
    expect(seenByB.body.data.status).toBe("disconnected");
    expect((await call(patchChannel, "/api/channels/whatsapp", b.cookie, WA, { agentEnabled: false }, "PATCH")).status).toBe(404);
    expect((await call(disconnect, "/api/channels/whatsapp", b.cookie, WA, undefined, "DELETE")).status).toBe(404);
    expect((await call(getChannel, "/api/channels/whatsapp", a.cookie, WA)).body.data.status).toBe("connected");
  });

  it("disconnecting keeps conversations, hands open ones to the seller and refuses sending", async () => {
    const { cookie, user } = await createTestSeller();
    await call(connect, "/api/channels/whatsapp/connect", cookie, WA, { mode: "demo" });
    const open = await createConversation(user._id);
    const closed = await createConversation(user._id, { customerHandle: "+923009999999", status: "closed" });

    const res = await call(disconnect, "/api/channels/whatsapp", cookie, WA, undefined, "DELETE");
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ channel: { status: "disconnected" }, handedOff: 1 });
    expect(await Conversation.findById(open._id).lean()).toMatchObject({ handoff: true, handoffReason: "channel_disconnected" });
    expect(await Conversation.findById(closed._id).lean()).toMatchObject({ handoff: false });

    const sent = await call(reply, `/api/conversations/${open._id}/messages`, cookie, { id: open._id.toString() }, { text: "Hello?" });
    expect(sent.status).toBe(409);
    expect(sent.body.code).toBe("CHANNEL_DISCONNECTED");
    expect(sent.body.message).toMatch(/disconnected/);
    expect(await Message.countDocuments({ conversationId: open._id })).toBe(0);
  });

  it("simulator injects customer messages into demo channels only", async () => {
    const { cookie, user } = await createTestSeller();
    expect((await call(simulate, "/api/channels/whatsapp/simulate", cookie, WA, { from: "03001234567", text: "Hi" })).status).toBe(404);
    await call(connect, "/api/channels/whatsapp/connect", cookie, WA, { mode: "demo" });
    engine.mockResolvedValueOnce({ replies: [{ type: "text", text: "Welcome!" }], handoff: false });
    const res = await call(simulate, "/api/channels/whatsapp/simulate", cookie, WA, { from: "03001234567", name: "Sana", text: "Hi" });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ outcome: "stored", agentCalled: true, replies: 1 });
    const msgs = await Message.find({ sellerId: user._id }).sort({ createdAt: 1 }).lean();
    expect(msgs.map((m) => [m.sender, m.text, m.status])).toEqual([
      ["customer", "Hi", "received"],
      ["agent", "Welcome!", "sent"],
    ]);

    const loc = await call(simulate, "/api/channels/whatsapp/simulate", cookie, WA, { from: "03001234567", kind: "location" });
    expect(loc.status).toBe(201);
    expect(engine.mock.calls[1][0].message).toMatchObject({ type: "location" });

    vi.stubEnv("NODE_ENV", "production");
    expect((await call(simulate, "/api/channels/whatsapp/simulate", cookie, WA, { from: "03001234567", text: "Hi" })).status).toBe(404);
  });
});

describe("outbound reliability", () => {
  it("backs off exponentially and gives up after 5 attempts", async () => {
    expect([1, 2, 3, 4].map(retryDelayMs)).toEqual([30_000, 60_000, 120_000, 240_000]);
    const { user } = await createTestSeller();
    await createChannel(user._id, { provider: "mock" });
    const conv = await createConversation(user._id);
    const t0 = new Date();

    const first = await sendOutbound({ sellerId: user._id, conversation: conv, content: { type: "text", text: "Order confirmed #fail" }, sender: "seller", now: t0 });
    expect(first).toMatchObject({ status: "failed", attempts: 1, error: { code: "MOCK_FAILURE" } });
    expect(first.nextRetryAt!.getTime() - t0.getTime()).toBe(30_000);

    // Not due yet.
    expect(await retryDueMessages(new Date(t0.getTime() + 10_000))).toMatchObject({ processed: 0 });

    let now = t0;
    for (let attempt = 2; attempt <= MAX_SEND_ATTEMPTS; attempt += 1) {
      const msg = await Message.findById(first._id).lean();
      now = msg!.nextRetryAt!;
      expect(await retryDueMessages(now)).toMatchObject({ processed: 1, failed: 1 });
      const after = await Message.findById(first._id).lean();
      expect(after?.attempts).toBe(attempt);
      if (attempt < MAX_SEND_ATTEMPTS) expect(after!.nextRetryAt!.getTime() - now.getTime()).toBe(retryDelayMs(attempt));
    }
    const final = await Message.findById(first._id).lean();
    expect(final).toMatchObject({ status: "failed", attempts: 5, nextRetryAt: null });
    expect(await retryDueMessages(new Date(now.getTime() + 3_600_000))).toMatchObject({ processed: 0 });
  });

  it("retries succeed once the provider recovers", async () => {
    stubMetaEnv();
    let down = true;
    const fetchMock = stubGraphFetch(() => (down ? { status: 500, json: { error: { message: "Service unavailable", code: 2 } } } : undefined));
    const { user } = await createTestSeller();
    await createChannel(user._id);
    const conv = await createConversation(user._id);
    const msg = await sendOutbound({ sellerId: user._id, conversation: conv, content: { type: "text", text: "Hi" }, sender: "seller" });
    expect(msg.status).toBe("failed");
    down = false;
    expect(await retryDueMessages(new Date(Date.now() + 60_000))).toMatchObject({ processed: 1, sent: 1 });
    expect(await Message.findById(msg._id).lean()).toMatchObject({ status: "sent", attempts: 2, error: null });
    expect(sendCalls(fetchMock)).toHaveLength(2);
  });

  it("an invalid token puts the channel in error and is not retried", async () => {
    stubGraphFetch(() => ({ status: 401, json: { error: { message: "Session has expired", code: 190 } } }));
    const { user } = await createTestSeller();
    const ch = await createChannel(user._id);
    const conv = await createConversation(user._id);
    const msg = await sendOutbound({ sellerId: user._id, conversation: conv, content: { type: "text", text: "Hi" }, sender: "agent" });
    expect(msg).toMatchObject({ status: "failed", nextRetryAt: null });
    expect(await Channel.findById(ch._id).lean()).toMatchObject({ status: "error", lastError: { message: expect.stringMatching(/expired/) } });

    // The seller gets one "reconnect" alert, not one per failed message.
    await sendOutbound({ sellerId: user._id, conversation: conv, content: { type: "text", text: "Hi again" }, sender: "agent" });
    const alerts = await Notification.find({ sellerId: user._id, type: "channel_error" }).lean();
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ link: "/dashboard/channels", priority: "high", title: "WhatsApp needs reconnecting" });
    expect(alerts[0].body).toMatch(/expired/);
  });

  it("cron route needs the CRON_SECRET bearer token", async () => {
    vi.stubEnv("CRON_SECRET", "cron-secret-xyz");
    expect((await callRoute(cronRetry, makeRequest("/api/cron/channels/retry", { method: "POST" }))).status).toBe(401);
    expect((await callRoute(cronRetry, makeRequest("/api/cron/channels/retry", { method: "POST", headers: { authorization: "Bearer nope" } }))).status).toBe(401);
    const ok = await callRoute(cronRetry, makeRequest("/api/cron/channels/retry", { method: "POST", headers: { authorization: "Bearer cron-secret-xyz" } }));
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ processed: expect.any(Number) });
    expect((await callRoute(cronGetRetry, makeRequest("/api/cron/channels/retry", { headers: { authorization: "Bearer cron-secret-xyz" } }))).status).toBe(200);

    vi.stubEnv("CRON_SECRET", "");
    expect((await callRoute(cronRetry, makeRequest("/api/cron/channels/retry", { method: "POST", headers: { authorization: "Bearer " } }))).status).toBe(503);
  });

  it("a retry after disconnect fails for good with a clear reason", async () => {
    const { user } = await createTestSeller();
    const ch = await createChannel(user._id, { provider: "mock" });
    const conv = await createConversation(user._id);
    const msg = await sendOutbound({ sellerId: user._id, conversation: conv, content: { type: "text", text: "x #fail" }, sender: "seller" });
    await Channel.updateOne({ _id: ch._id }, { $set: { status: "disconnected" } });
    await retryDueMessages(new Date(Date.now() + 60_000));
    expect(await Message.findById(msg._id).lean()).toMatchObject({ status: "failed", nextRetryAt: null, error: { code: "CHANNEL_DISCONNECTED" } });
  });

  it("Instagram: stops at 200 sends per hour and queues the rest for retry", async () => {
    const { user } = await createTestSeller();
    const ch = await createChannel(user._id, { type: "instagram", provider: "mock" });
    const conv = await createConversation(user._id, { channelType: "instagram", customerHandle: "IGSID9" });
    const now = new Date();
    for (let i = 0; i < 3; i += 1) {
      expect((await sendOutbound({ sellerId: user._id, conversation: conv, content: { type: "text", text: `m${i}` }, sender: "agent", now })).status).toBe("sent");
    }
    // Fast-forward the hourly counter to the limit (same key/window as lib/rate-limit).
    const windowMs = 3600 * 1000;
    const windowStart = Math.floor(Date.now() / windowMs) * windowMs;
    await RateLimitBucket.updateOne({ _id: `ig-send:${ch._id.toString()}|${windowStart}` }, { $set: { count: INSTAGRAM_CALLS_PER_HOUR - 1 } });
    expect((await sendOutbound({ sellerId: user._id, conversation: conv, content: { type: "text", text: "200th" }, sender: "agent", now })).status).toBe("sent");

    const over = await sendOutbound({ sellerId: user._id, conversation: conv, content: { type: "text", text: "one too many" }, sender: "agent", now });
    expect(over).toMatchObject({ status: "failed", error: { code: "RATE_LIMITED" } });
    expect(over.nextRetryAt!.getTime()).toBeGreaterThan(now.getTime());

    // Another Instagram account has its own limit.
    const other = await createTestSeller();
    await createChannel(other.user._id, { type: "instagram", provider: "mock" });
    const otherConv = await createConversation(other.user._id, { channelType: "instagram", customerHandle: "IGSID9" });
    expect((await sendOutbound({ sellerId: other.user._id, conversation: otherConv, content: { type: "text", text: "hi" }, sender: "agent", now })).status).toBe("sent");
  });
});
