import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as igWebhookGet, POST as igWebhookPost } from "@/app/(backend)/api/webhooks/instagram/route";
import { GET as waWebhookGet, POST as waWebhook } from "@/app/(backend)/api/webhooks/whatsapp/route";
import { processInboundMessage } from "@/lib/agent/engine";
import Conversation from "@/models/Conversation";
import Message from "@/models/Message";
import {
  META_VERIFY,
  createChannel,
  createCustomer,
  sendCalls,
  signedWebhook,
  stubGraphFetch,
  stubMetaEnv,
  waStatusPayload,
  waTextPayload,
} from "@/test/channels-fixtures";
import { callRoute, createTestSeller, makeRequest } from "@/test/helpers";

vi.mock("@/lib/agent/engine", () => ({ processInboundMessage: vi.fn() }));
const engine = vi.mocked(processInboundMessage);

beforeEach(() => {
  stubMetaEnv();
  engine.mockReset();
  engine.mockResolvedValue({ replies: [], handoff: false });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const post = (payload: unknown, opts?: { signature?: string | null }) => callRoute(waWebhook, signedWebhook("/api/webhooks/whatsapp", payload, opts));

describe("webhook verification (GET)", () => {
  const verify = (handler: typeof waWebhookGet, token: string) =>
    callRoute(handler, makeRequest("/api/webhooks/whatsapp", { searchParams: { "hub.mode": "subscribe", "hub.verify_token": token, "hub.challenge": "1158201444" } }));

  it("echoes the challenge for the right verify token", async () => {
    const res = await verify(waWebhookGet, META_VERIFY);
    expect(res.status).toBe(200);
    expect(await res.res.text()).toBe("1158201444");
    expect((await verify(igWebhookGet, META_VERIFY)).status).toBe(200);
  });

  it("refuses a wrong token", async () => {
    expect((await verify(waWebhookGet, "wrong")).status).toBe(403);
  });
});

describe("webhook signature (POST)", () => {
  it("accepts a valid signature and rejects invalid or missing ones", async () => {
    const payload = waTextPayload("000");
    expect((await post(payload)).status).toBe(200);
    expect((await post(payload, { signature: "sha256=" + "0".repeat(64) })).status).toBe(401);
    expect((await post(payload, { signature: null })).status).toBe(401);
    const ig = await callRoute(igWebhookPost, signedWebhook("/api/webhooks/instagram", { object: "instagram", entry: [] }, { signature: "sha256=bad" }));
    expect(ig.status).toBe(401);
  });

  it("answers 503 when the app secret isn't configured", async () => {
    vi.stubEnv("META_APP_SECRET", "");
    expect((await post(waTextPayload("000"))).status).toBe(503);
  });
});

describe("inbound pipeline", () => {
  it("routes each message to the seller who owns the phone number id", async () => {
    stubGraphFetch();
    const a = await createTestSeller();
    const b = await createTestSeller();
    const chA = await createChannel(a.user._id);
    const chB = await createChannel(b.user._id);

    await post(waTextPayload(chB.externalAccountId!, { text: "For B" }));
    await post(waTextPayload("999999999", { text: "Nobody" }));

    expect(await Message.countDocuments({ sellerId: a.user._id })).toBe(0);
    const msgs = await Message.find({ sellerId: b.user._id }).lean();
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({ direction: "inbound", sender: "customer", text: "For B", status: "received" });
    const conv = await Conversation.findOne({ sellerId: b.user._id }).lean();
    expect(conv).toMatchObject({ channelType: "whatsapp", customerHandle: "+923001234567", customerName: "Ayesha", unreadCount: 1, lastMessagePreview: "For B" });
    expect(conv?.channelId?.toString()).toBe(chB._id.toString());
    expect(chA).toBeTruthy();
  });

  it("is idempotent: the same message id twice is stored once", async () => {
    const { user } = await createTestSeller();
    const ch = await createChannel(user._id, { agentEnabled: false });
    const payload = waTextPayload(ch.externalAccountId!, { id: "wamid.SAME" });
    await post(payload);
    await post(payload);
    expect(await Message.countDocuments({ sellerId: user._id, externalId: "wamid.SAME" })).toBe(1);
    expect((await Conversation.findOne({ sellerId: user._id }).lean())?.unreadCount).toBe(1);
  });

  it("links the customer by phone number", async () => {
    const { user } = await createTestSeller();
    const ch = await createChannel(user._id, { agentEnabled: false });
    const customer = await createCustomer(user._id, "+923001234567");
    await post(waTextPayload(ch.externalAccountId!));
    expect((await Conversation.findOne({ sellerId: user._id }).lean())?.customerId?.toString()).toBe(customer._id.toString());
  });

  it("calls the agent, sends and stores its replies, and applies handoff", async () => {
    const fetchMock = stubGraphFetch();
    const { user } = await createTestSeller();
    const ch = await createChannel(user._id);
    engine.mockResolvedValueOnce({
      replies: [
        { type: "text", text: "Ji haan, available hai. Rs 3,500." },
        { type: "text", text: "Size batayein?" },
      ],
      handoff: true,
      handoffReason: "customer_asked",
      meta: { model: "test", tools: ["searchProducts"] },
    });

    await post(waTextPayload(ch.externalAccountId!, { text: "Lawn suit?" }));

    expect(engine).toHaveBeenCalledTimes(1);
    const input = engine.mock.calls[0][0];
    expect(input).toMatchObject({ channelType: "whatsapp", customerHandle: "+923001234567", customerName: "Ayesha", message: { type: "text", text: "Lawn suit?" } });
    expect(input.sellerId.toString()).toBe(user._id.toString());
    expect(input.messageId).toBeTruthy();

    const sent = sendCalls(fetchMock);
    expect(sent.map((b) => b.text.body)).toEqual(["Ji haan, available hai. Rs 3,500.", "Size batayein?"]);
    expect(sent[0].to).toBe("923001234567");

    const out = await Message.find({ sellerId: user._id, direction: "outbound" }).sort({ createdAt: 1 }).lean();
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ sender: "agent", status: "sent", attempts: 1, agentMeta: { model: "test", tools: ["searchProducts"] } });
    expect(out[0].externalId).toMatch(/^wamid\.out/);

    const conv = await Conversation.findOne({ sellerId: user._id }).lean();
    expect(conv).toMatchObject({ handoff: true, handoffReason: "customer_asked", lastMessagePreview: "Size batayein?" });
  });

  it("doesn't call the agent when it's off for the channel or the chat is handed off", async () => {
    stubGraphFetch();
    const { user } = await createTestSeller();
    const off = await createChannel(user._id, { agentEnabled: false });
    await post(waTextPayload(off.externalAccountId!));
    expect(engine).not.toHaveBeenCalled();

    const other = await createTestSeller();
    const on = await createChannel(other.user._id);
    engine.mockResolvedValueOnce({ replies: [], handoff: true, handoffReason: "customer_asked" });
    await post(waTextPayload(on.externalAccountId!, { text: "1" }));
    await post(waTextPayload(on.externalAccountId!, { text: "2" }));
    expect(engine).toHaveBeenCalledTimes(1);
    expect(await Message.countDocuments({ sellerId: other.user._id, direction: "inbound" })).toBe(2);
  });

  it("hands off when the agent throws", async () => {
    const { user } = await createTestSeller();
    const ch = await createChannel(user._id);
    engine.mockRejectedValueOnce(new Error("model down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await post(waTextPayload(ch.externalAccountId!));
    expect(await Conversation.findOne({ sellerId: user._id }).lean()).toMatchObject({ handoff: true, handoffReason: "agent_error" });
  });

  it("WhatsApp 24-hour rule: a late free-form reply is not sent and the chat goes to the seller", async () => {
    const fetchMock = stubGraphFetch();
    const { user } = await createTestSeller();
    const ch = await createChannel(user._id);
    engine.mockResolvedValueOnce({ replies: [{ type: "text", text: "Sorry for the delay" }], handoff: false });
    // Meta delivered this webhook a day late.
    await post(waTextPayload(ch.externalAccountId!, { timestamp: new Date(Date.now() - 25 * 60 * 60 * 1000) }));

    expect(sendCalls(fetchMock)).toHaveLength(0);
    expect(await Message.countDocuments({ sellerId: user._id, direction: "outbound" })).toBe(0);
    expect(await Conversation.findOne({ sellerId: user._id }).lean()).toMatchObject({ handoff: true, handoffReason: "outside_24h_window" });
  });

  it("updates delivery ticks from statuses and never moves them backwards", async () => {
    stubGraphFetch();
    const { user } = await createTestSeller();
    const ch = await createChannel(user._id);
    engine.mockResolvedValueOnce({ replies: [{ type: "text", text: "Hi" }], handoff: false });
    await post(waTextPayload(ch.externalAccountId!));
    const out = await Message.findOne({ sellerId: user._id, direction: "outbound" }).lean();
    const id = out!.externalId!;

    await post(waStatusPayload(ch.externalAccountId!, [{ id, status: "delivered" }]));
    expect((await Message.findById(out!._id).lean())?.status).toBe("delivered");
    await post(waStatusPayload(ch.externalAccountId!, [{ id, status: "read" }]));
    await post(waStatusPayload(ch.externalAccountId!, [{ id, status: "delivered" }]));
    const after = await Message.findById(out!._id).lean();
    expect(after?.status).toBe("read");
    expect(after?.readAt).toBeTruthy();

    await post(waStatusPayload(ch.externalAccountId!, [{ id, status: "failed", errors: [{ code: 131026, title: "Message undeliverable" }] }]));
    expect(await Message.findById(out!._id).lean()).toMatchObject({ status: "failed", error: { message: "Message undeliverable", code: "131026" } });
  });

  it("Instagram: routes by account id, ignores echoes and marks reads", async () => {
    const fetchMock = stubGraphFetch();
    const { user } = await createTestSeller();
    const ch = await createChannel(user._id, { type: "instagram", accessToken: "EAApagetoken" });
    engine.mockResolvedValueOnce({ replies: [{ type: "text", text: "Hello from the shop" }], handoff: false });
    const ig = (messaging: unknown[]) => ({ object: "instagram", entry: [{ id: ch.externalAccountId, time: Date.now(), messaging }] });

    await callRoute(igWebhookPost, signedWebhook("/api/webhooks/instagram", ig([{ sender: { id: "IGSID7" }, recipient: { id: ch.externalAccountId }, timestamp: Date.now(), message: { mid: "mid.in1", text: "Price?" } }])));
    await callRoute(igWebhookPost, signedWebhook("/api/webhooks/instagram", ig([{ sender: { id: ch.externalAccountId }, recipient: { id: "IGSID7" }, timestamp: Date.now(), message: { mid: "mid.echo", text: "Hello from the shop", is_echo: true } }])));

    const sent = sendCalls(fetchMock);
    expect(sent).toEqual([{ recipient: { id: "IGSID7" }, message: { text: "Hello from the shop" } }]);
    expect(await Message.countDocuments({ sellerId: user._id })).toBe(2);
    const out = await Message.findOne({ sellerId: user._id, direction: "outbound" }).lean();

    await callRoute(igWebhookPost, signedWebhook("/api/webhooks/instagram", ig([{ sender: { id: "IGSID7" }, recipient: { id: ch.externalAccountId }, timestamp: Date.now(), read: { mid: out!.externalId } }])));
    expect((await Message.findById(out!._id).lean())?.status).toBe("read");
  });
});
