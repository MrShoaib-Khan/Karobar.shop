import type { LanguageModelV4CallOptions } from "@ai-sdk/provider";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, describe, expect, it } from "vitest";

import { POST as askAssistant } from "@/app/(backend)/api/agent/assistant/route";
import { POST as playground } from "@/app/(backend)/api/agent/playground/route";
import { GET as getSettings, PATCH as patchSettings } from "@/app/(backend)/api/agent/settings/route";
import { GET as getStats } from "@/app/(backend)/api/agent/stats/route";
import { call, lastToolResults, text } from "@/lib/agent/demo-model";
import { setChatModelForTests } from "@/lib/ai/provider";
import { Conversation } from "@/models/Conversation";
import { Customer } from "@/models/Customer";
import { Message } from "@/models/Message";
import { Notification } from "@/models/Notification";
import { Order } from "@/models/Order";
import { Product } from "@/models/Product";
import { createOrder, cancelOrder } from "@/services/orders";
import { agentActor, makeProduct, orderInput, sellerActor } from "@/services/orders/test-fixtures";
import { callRoute, createTestSeller, makeRequest } from "@/test/helpers";

const ALL_DAY = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, { open: "00:00", close: "00:00", closed: false }]));

const send = (handler: Parameters<typeof callRoute>[0], url: string, cookie: string, body?: unknown, method = "POST") =>
  callRoute(handler, makeRequest(url, { method, body, cookie }));

async function sellerWithHours() {
  return createTestSeller({ businessProfile: { operatingHours: ALL_DAY, timezone: "Asia/Karachi" } as never });
}

afterEach(() => setChatModelForTests(null));

describe("/api/agent/settings", () => {
  it("needs a seller session", async () => {
    const res = await callRoute(getSettings, makeRequest("/api/agent/settings"));
    expect(res.status).toBe(401);
  });

  it("creates defaults on first read and reports the AI status", async () => {
    const { cookie } = await createTestSeller();
    const res = await send(getSettings, "/api/agent/settings", cookie, undefined, "GET");
    expect(res.status).toBe(200);
    expect(res.body.data.settings).toMatchObject({ enabled: true, tone: "friendly", language: "auto", canCreateOrders: true, confirmBeforeOrder: true, spamLimits: { perMinute: 20, perDay: 200 } });
    expect(res.body.data.ai).toEqual({ provider: "mock", model: "mock-chat", configured: false });
  });

  it("validates and saves changes", async () => {
    const { cookie } = await createTestSeller();
    const bad = await send(patchSettings, "/api/agent/settings", cookie, {
      agentName: "A",
      tone: "angry",
      greetingMessage: "  ",
      faqs: [{ question: "", answer: "x" }],
      spamLimits: { perMinute: 50, perDay: 20 },
      handoffKeywords: ["x"],
    }, "PATCH");
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.errors)).toEqual(expect.arrayContaining(["agentName", "tone", "greetingMessage", "faqs.0.question", "spamLimits.perDay", "handoffKeywords.0"]));

    const unknown = await send(patchSettings, "/api/agent/settings", cookie, { sellerId: "x" }, "PATCH");
    expect(unknown.status).toBe(400);
    const empty = await send(patchSettings, "/api/agent/settings", cookie, {}, "PATCH");
    expect(empty.status).toBe(400);

    const ok = await send(patchSettings, "/api/agent/settings", cookie, {
      enabled: false,
      agentName: "Hina",
      language: "roman_ur",
      handoffKeywords: ["Manager", "manager", "wholesale"],
      faqs: [{ question: "Delivery charges?", answer: "Rs 200 all over Pakistan" }],
      instructions: "Always mention free delivery above Rs 5,000",
      spamLimits: { perMinute: 10, perDay: 100 },
    }, "PATCH");
    expect(ok.status).toBe(200);
    expect(ok.body.data.settings).toMatchObject({ enabled: false, agentName: "Hina", language: "roman_ur", handoffKeywords: ["manager", "wholesale"], spamLimits: { perMinute: 10, perDay: 100 } });

    const cleared = await send(patchSettings, "/api/agent/settings", cookie, { instructions: "" }, "PATCH");
    expect(cleared.body.data.settings.instructions).toBe("");
  });
});

describe("/api/agent/playground", () => {
  it("runs the real engine without touching the inbox or creating real orders", async () => {
    const { user, cookie } = await sellerWithHours();
    const product = await makeProduct(user._id, { name: "Peshawari chappal", price: 2800, stockQuantity: 3, variants: [{ name: "Size", options: ["8", "9", "10"], priceModifier: 0 }] });
    const details = { customerName: "Usman Tariq", address: "House 9, Street 3, Hayatabad", city: "Peshawar", items: [{ productId: product._id.toString(), variant: "9", quantity: 1 }] };

    // 1) Demo model (no key): greeting + products.
    const first = await send(playground, "/api/agent/playground", cookie, { channelType: "whatsapp", message: { type: "text", text: "peshawari chappal hai?" } });
    expect(first.status).toBe(200);
    const replies1 = first.body.data.replies.map((r: { text: string }) => r.text);
    expect(replies1[0]).toContain("Assalam o Alaikum");
    expect(replies1[1]).toContain("Peshawari chappal — Rs 2,800");
    expect(first.body.data.meta).toMatchObject({ test: true, demo: true });
    let state = first.body.data.state;
    expect(state.agentState.greeted).toBe(true);
    const history = [{ role: "customer", text: "peshawari chappal hai?" }, ...replies1.map((t: string) => ({ role: "agent", text: t }))];

    // 2) Summary, then 3) "yes" → the real order service validates, then everything is rolled back.
    setChatModelForTests(
      new MockLanguageModelV4({
        doGenerate: [
          { content: [call("createOrder", details)], finishReason: { unified: "tool-calls", raw: "tool_calls" }, usage: usage(), warnings: [] },
          { content: [text("Total Rs 2,800. Reply YES.")], finishReason: { unified: "stop", raw: "stop" }, usage: usage(), warnings: [] },
        ],
      })
    );
    const summary = await send(playground, "/api/agent/playground", cookie, { channelType: "whatsapp", message: { type: "text", text: "size 9 order kar do" }, history, state });
    expect(summary.body.data.replies.at(-1).text).toBe("Total Rs 2,800. Reply YES.");
    state = summary.body.data.state;
    expect(state.agentState.pendingOrder.quote.total).toBe(2800);

    const steps = [
      () => [call("createOrder", { ...details, confirmed: true })],
      (o: LanguageModelV4CallOptions) => {
        const r = lastToolResults(o.prompt)[0].value as { orderNumber: string; test: boolean };
        return [text(`Order ${r.orderNumber} placed (test: ${r.test}).`)];
      },
    ];
    let i = 0;
    setChatModelForTests(new MockLanguageModelV4({ doGenerate: async (o) => { const content = steps[i++](o); return { content, finishReason: { unified: i === 1 ? "tool-calls" : "stop", raw: "x" }, usage: usage(), warnings: [] }; } }));
    const yes = await send(playground, "/api/agent/playground", cookie, { channelType: "whatsapp", message: { type: "text", text: "yes" }, history, state });
    expect(yes.body.data.replies.at(-1).text).toBe("Order TEST-1001 placed (test: true).");

    // 4) Voice note and location pin work too.
    const voice = await send(playground, "/api/agent/playground", cookie, { channelType: "instagram", message: { type: "audio" }, state: { language: "en", agentState: { greeted: true } } });
    expect(voice.body.data.replies[0].text).toContain("voice notes");
    const pin = await send(playground, "/api/agent/playground", cookie, { channelType: "whatsapp", message: { type: "location", latitude: 34.0, longitude: 71.5 }, state: { agentState: { greeted: true } } });
    expect(pin.body.data.state.addressHint).toMatchObject({ lat: 34, lng: 71.5 });

    // Nothing was written: no conversations, messages, orders, customers or notifications; stock untouched.
    expect(await Conversation.countDocuments({ sellerId: user._id })).toBe(0);
    expect(await Message.countDocuments({ sellerId: user._id })).toBe(0);
    expect(await Order.countDocuments({ sellerId: user._id })).toBe(0);
    expect(await Customer.countDocuments({ sellerId: user._id })).toBe(0);
    expect(await Notification.countDocuments({ sellerId: user._id })).toBe(0);
    expect((await Product.findById(product._id).lean())?.stockQuantity).toBe(3);

    // A later real order still gets the first number.
    const real = await createOrder(user._id, orderInput([{ productId: product._id.toString(), quantity: 1, variantSelection: [{ name: "Size", option: "9" }] }]), sellerActor(user._id));
    expect(real.orderNumber).toBe("KRB-1001");
  });

  it("validates the message", async () => {
    const { cookie } = await createTestSeller();
    const res = await send(playground, "/api/agent/playground", cookie, { channelType: "sms", message: { type: "text", text: "" } });
    expect(res.status).toBe(400);
    expect(res.body.errors).toHaveProperty("channelType");
  });
});

function usage() {
  return { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } };
}

describe("/api/agent/assistant and /api/agent/stats", () => {
  it("answers store questions with real numbers (demo model)", async () => {
    const { user, cookie } = await createTestSeller();
    const a = await makeProduct(user._id, { name: "Lawn suit Gulnar", price: 3000, stockQuantity: 20 });
    const b = await makeProduct(user._id, { name: "Silk dupatta", price: 1200, stockQuantity: 2, lowStockThreshold: 5 });
    await createOrder(user._id, orderInput([{ productId: a._id.toString(), quantity: 2 }]), sellerActor(user._id));
    await createOrder(user._id, orderInput([{ productId: b._id.toString(), quantity: 1 }], { customer: { name: "Bilal", phone: "0321 1234567" } }), agentActor);
    const cancelled = await createOrder(user._id, orderInput([{ productId: a._id.toString(), quantity: 1 }], { customer: { name: "Zara", phone: "0333 1234567" } }), sellerActor(user._id));
    await cancelOrder(user._id, cancelled.id, sellerActor(user._id), {});

    const ask = async (question: string) => (await send(askAssistant, "/api/agent/assistant", cookie, { question })).body.data;

    const sales = await ask("How much did I sell today?");
    expect(sales.answer).toBe("Today: 2 orders, sales Rs 7,200 (average Rs 3,600). 1 cancelled.");
    expect(sales.meta.toolCalls).toEqual([{ name: "salesSummary", input: { period: "today" } }]);

    expect((await ask("kitne orders pending hain?")).answer).toContain("Pending 2");
    expect((await ask("Which products are low on stock?")).answer).toContain("Silk dupatta — 1 left");
    expect((await ask("best selling products this week")).answer).toContain("1. Lawn suit Gulnar — 2 sold, Rs 6,000");
    expect((await ask("what about KRB-1001?")).answer).toContain("KRB-1001 — Pending. Sana Malik, Lahore");
    expect((await ask("How many orders did the AI agent book today?")).answer).toContain("booked 1 order (Rs 1,200)");

    // Another seller sees none of it.
    const other = await createTestSeller();
    const theirs = (await send(askAssistant, "/api/agent/assistant", other.cookie, { question: "sales today?" })).body.data;
    expect(theirs.answer).toBe("Today: 0 orders, sales Rs 0.");
  });

  it("works with a real-model style tool loop", async () => {
    const { user, cookie } = await createTestSeller();
    const p = await makeProduct(user._id, { price: 4100 });
    await createOrder(user._id, orderInput([{ productId: p._id.toString(), quantity: 1 }]), sellerActor(user._id));
    const steps = [
      () => [call("salesSummary", { period: "this_week" })],
      (o: LanguageModelV4CallOptions) => [text(`This week you sold ${(lastToolResults(o.prompt)[0].value as { salesText: string }).salesText}.`)],
    ];
    let i = 0;
    setChatModelForTests(new MockLanguageModelV4({ doGenerate: async (o) => { const content = steps[i++](o); return { content, finishReason: { unified: i === 1 ? "tool-calls" : "stop", raw: "x" }, usage: usage(), warnings: [] }; } }));
    const res = await send(askAssistant, "/api/agent/assistant", cookie, { question: "Is hafte kitni sale hui?" });
    expect(res.body.data.answer).toBe("This week you sold Rs 4,100.");
  });

  it("reports messages handled and orders booked by the AI", async () => {
    const { user, cookie } = await createTestSeller();
    const p = await makeProduct(user._id, { price: 1000 });
    const conv = await Conversation.create({ sellerId: user._id, channelType: "whatsapp", customerHandle: "+923001234567", customerName: "Sana" });
    await Message.create([
      { sellerId: user._id, conversationId: conv._id, direction: "inbound", sender: "customer", type: "text", text: "price?", status: "received" },
      { sellerId: user._id, conversationId: conv._id, direction: "outbound", sender: "agent", type: "text", text: "Rs 1,000", status: "sent" },
      { sellerId: user._id, conversationId: conv._id, direction: "outbound", sender: "agent", type: "text", text: "Order placed", status: "sent" },
      { sellerId: user._id, conversationId: conv._id, direction: "outbound", sender: "seller", type: "text", text: "Thanks!", status: "sent" },
    ]);
    await createOrder(user._id, orderInput([{ productId: p._id.toString(), quantity: 2 }]), agentActor, { conversationId: conv._id });
    await createOrder(user._id, orderInput([{ productId: p._id.toString(), quantity: 1 }]), sellerActor(user._id));

    const res = await send(getStats, "/api/agent/stats", cookie, undefined, "GET");
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ enabled: true, today: { messagesHandled: 2, ordersBooked: 1, ordersValue: 2000 }, last7Days: { messagesHandled: 2, ordersBooked: 1 } });
    expect(res.body.data.activity.map((a: { kind: string }) => a.kind)).toEqual(expect.arrayContaining(["reply", "order"]));
  });
});
