import type { LanguageModelV4CallOptions, LanguageModelV4Content } from "@ai-sdk/provider";
import { MockLanguageModelV4 } from "ai/test";
import type { Types } from "mongoose";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setChatModelForTests } from "@/lib/ai/provider";
import { AgentSettings, type IAgentSettings } from "@/models/AgentSettings";
import { Category } from "@/models/Category";
import { Conversation, type ConversationDoc } from "@/models/Conversation";
import { Message } from "@/models/Message";
import { Notification } from "@/models/Notification";
import { Order } from "@/models/Order";
import { Product } from "@/models/Product";
import { createCustomer, setCustomerBlocked } from "@/services/customers";
import { createOrder } from "@/services/orders";
import { agentActor, makeProduct, orderInput, sellerActor } from "@/services/orders/test-fixtures";
import { createTestSeller } from "@/test/helpers";

import { call, lastToolResults, parseDemoOrderForm, text } from "./demo-model";
import { processInboundMessage, type InboundMessage, type ProcessInboundResult } from "./engine";
import { PHRASES, type ConversationLanguage } from "./language";
import { buildAgentTools, type AgentToolContext } from "./tools";

const PHONE = "+923001234567";
const ALL_DAY = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, { open: "00:00", close: "00:00", closed: false }]));
const NINE_TO_NINE = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, { open: "09:00", close: "21:00", closed: false }]));

type Step = (opts: LanguageModelV4CallOptions) => LanguageModelV4Content[];

/** A MockLanguageModelV4 that plays `steps` in order (one per model call). */
function scripted(steps: Step[]) {
  let i = 0;
  const model = new MockLanguageModelV4({
    modelId: "scripted",
    doGenerate: async (opts) => {
      const content = steps[Math.min(i, steps.length - 1)](opts);
      i += 1;
      return {
        content,
        finishReason: content.some((c) => c.type === "tool-call") ? { unified: "tool-calls", raw: "tool_calls" } : { unified: "stop", raw: "stop" },
        usage: { inputTokens: { total: 12, noCache: 12, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 7, text: 7, reasoning: 0 } },
        warnings: [],
      };
    },
  });
  setChatModelForTests(model);
  return model;
}

/** Value of the tool result the model just received. */
const toolValue = <T = Record<string, unknown>>(opts: LanguageModelV4CallOptions) => lastToolResults(opts.prompt)[0]?.value as T;

async function seller(hours: Record<string, unknown> = ALL_DAY, settings: Partial<IAgentSettings> = {}) {
  const { user } = await createTestSeller({ businessName: "Hina Lawn House", businessProfile: { operatingHours: hours, timezone: "Asia/Karachi" } as never });
  if (Object.keys(settings).length) await AgentSettings.create({ sellerId: user._id, ...settings });
  return user._id as Types.ObjectId;
}

async function conversation(
  sellerId: Types.ObjectId,
  overrides: Partial<{ channelType: "whatsapp" | "instagram"; customerHandle: string; customerName: string; language: ConversationLanguage; agentState: Record<string, unknown> }> = {}
): Promise<ConversationDoc> {
  const [doc] = await Conversation.create([{ sellerId, channelType: "whatsapp", customerHandle: PHONE, ...overrides }]);
  return doc;
}

/** Acts like the channels layer: stores the inbound message, calls the engine, stores the replies. */
async function chat(conv: ConversationDoc, message: InboundMessage | string, now?: Date): Promise<ProcessInboundResult> {
  const msg: InboundMessage = typeof message === "string" ? { type: "text", text: message } : message;
  const inbound = await Message.create({
    sellerId: conv.sellerId,
    conversationId: conv._id,
    direction: "inbound",
    sender: "customer",
    type: msg.type === "sticker" ? "image" : msg.type,
    text: msg.type === "text" ? msg.text : null,
    status: "received",
  });
  const res = await processInboundMessage({
    sellerId: conv.sellerId,
    channelType: conv.channelType,
    conversationId: conv._id,
    customerHandle: conv.customerHandle,
    customerName: conv.customerName ?? null,
    message: msg,
    messageId: inbound._id,
    now,
  });
  for (const r of res.replies) {
    if (r.type === "text") await Message.create({ sellerId: conv.sellerId, conversationId: conv._id, direction: "outbound", sender: "agent", type: "text", text: r.text, status: "sent", agentMeta: res.meta });
  }
  return res;
}

const texts = (r: ProcessInboundResult) => r.replies.map((m) => (m.type === "text" ? m.text : "")).join("\n");

afterEach(() => setChatModelForTests(null));

describe("processInboundMessage — rules before the model", () => {
  it("hands everything to the seller when the agent is off", async () => {
    const sellerId = await seller(ALL_DAY, { enabled: false });
    const conv = await conversation(sellerId);
    const res = await chat(conv, "lawn suit price?");
    expect(res).toMatchObject({ replies: [], handoff: true, handoffReason: "agent_disabled" });
  });

  it("goes silent over the spam limit and hands off only once", { timeout: 90_000 }, async () => {
    const sellerId = await seller(ALL_DAY, { spamLimits: { perMinute: 3, perDay: 100 } });
    const conv = await conversation(sellerId, { agentState: { greeted: true } });
    // Counters use fixed one-minute windows: don't start right before a window ends.
    const intoMinute = Date.now() % 60_000;
    if (intoMinute > 45_000) await new Promise((r) => setTimeout(r, 60_000 - intoMinute + 50));
    for (let i = 0; i < 3; i++) expect((await chat(conv, `hello ${i}`)).handoff).toBe(false);
    const over = await chat(conv, "hello again");
    expect(over).toMatchObject({ replies: [], handoff: true, handoffReason: "spam_limit" });
    const still = await chat(conv, "hello??");
    expect(still).toMatchObject({ replies: [], handoff: false });
  });

  it.each([
    ["ur", PHRASES.voiceNote.ur],
    ["roman_ur", PHRASES.voiceNote.roman_ur],
    ["en", PHRASES.voiceNote.en],
  ] as [ConversationLanguage, string][])("asks for typing after a voice note (%s)", async (language, expected) => {
    const sellerId = await seller();
    const conv = await conversation(sellerId, { language, agentState: { greeted: true } });
    const res = await chat(conv, { type: "audio", mimeType: "audio/ogg" });
    expect(res.handoff).toBe(false);
    expect(texts(res)).toBe(expected);
  });

  it("answers a voice note in English + Roman Urdu when the language is unknown, after the greeting", async () => {
    const sellerId = await seller();
    const conv = await conversation(sellerId);
    const res = await chat(conv, { type: "audio" });
    expect(res.replies).toHaveLength(2);
    expect(texts(res)).toContain("Assalam o Alaikum");
    expect(texts(res)).toContain(PHRASES.voiceNote.en);
    expect(texts(res)).toContain(PHRASES.voiceNote.roman_ur);
  });

  it("stores a location pin as the address hint", async () => {
    const sellerId = await seller();
    const conv = await conversation(sellerId, { language: "roman_ur", agentState: { greeted: true } });
    const res = await chat(conv, { type: "location", latitude: 31.5204, longitude: 74.3587, name: "Home", address: "Gulberg III, Lahore" });
    expect(texts(res)).toBe(PHRASES.locationSaved.roman_ur);
    const saved = await Conversation.findById(conv._id).lean();
    expect(saved?.addressHint).toMatchObject({ lat: 31.5204, lng: 74.3587, label: "Home", address: "Gulberg III, Lahore" });
  });

  it("asks for text when a picture arrives without a caption", async () => {
    const sellerId = await seller();
    const conv = await conversation(sellerId, { language: "en", agentState: { greeted: true } });
    expect(texts(await chat(conv, { type: "image", caption: null }))).toBe(PHRASES.mediaAsk.en);
  });

  it("sends the closed message once per closed period (Pakistan time) and keeps answering", async () => {
    const sellerId = await seller(NINE_TO_NINE);
    await makeProduct(sellerId, { name: "Lawn suit Gulnar", price: 3000 });
    const conv = await conversation(sellerId, { agentState: { greeted: true } });
    const closedText = "We're closed right now. Leave your message and we'll reply when we open.";

    const night1 = await chat(conv, "lawn suit", new Date("2026-12-07T16:00:00Z")); // Mon 21:00 PKT
    expect(night1.replies[0]).toEqual({ type: "text", text: closedText });
    expect(texts(night1)).toContain("Rs 3,000"); // still answers from tools
    expect(night1.meta?.shopOpen).toBe(false);

    const night1b = await chat(conv, "lawn suit please", new Date("2026-12-07T23:59:00Z")); // Tue 04:59 PKT
    expect(texts(night1b)).not.toContain(closedText);

    const morning = await chat(conv, "lawn suit", new Date("2026-12-08T04:00:00Z")); // Tue 09:00 PKT
    expect(texts(morning)).not.toContain(closedText);
    expect(morning.meta?.shopOpen).toBe(true);

    const night2 = await chat(conv, "lawn suit", new Date("2026-12-08T16:30:00Z")); // Tue 21:30 PKT
    expect(night2.replies[0]).toEqual({ type: "text", text: closedText });
  });

  it("doesn't book orders while closed: details saved and handed to the seller", async () => {
    const sellerId = await seller(NINE_TO_NINE, { confirmBeforeOrder: false });
    const product = await makeProduct(sellerId, { price: 2500 });
    const conv = await conversation(sellerId, { agentState: { greeted: true } });
    scripted([
      () => [call("createOrder", { customerName: "Sana Malik", address: "House 5, Street 2, Gulberg", city: "Lahore", items: [{ productId: product._id.toString(), quantity: 1 }] })],
      (o) => [text(`Saved! ${String(toolValue(o).message).slice(0, 20)}`)],
    ]);
    const res = await chat(conv, "order kar do", new Date("2026-12-07T18:00:00Z"));
    expect(res).toMatchObject({ handoff: true, handoffReason: "order_while_closed" });
    expect(await Order.countDocuments({ sellerId })).toBe(0);
    const saved = await Conversation.findById(conv._id).lean();
    expect((saved?.agentState as { closedOrderRequest?: { total: number } }).closedOrderRequest?.total).toBe(2500);
  });

  it("hands off on seller keywords, requests for a person, complaints and repeated confusion", async () => {
    const sellerId = await seller(ALL_DAY, { handoffKeywords: ["manager", "wholesale"] });
    const handoffText = "I'm connecting you with our team. They'll reply shortly.";

    const c1 = await conversation(sellerId, { customerHandle: "+923001111111", agentState: { greeted: true } });
    expect(await chat(c1, "wholesale rate chahiye")).toMatchObject({ handoff: true, handoffReason: "keyword", replies: [{ type: "text", text: handoffText }] });

    const c2 = await conversation(sellerId, { customerHandle: "+923002222222", agentState: { greeted: true } });
    expect(await chat(c2, "Can I talk to a real person?")).toMatchObject({ handoff: true, handoffReason: "human_request" });

    const c3 = await conversation(sellerId, { customerHandle: "+923003333333", agentState: { greeted: true } });
    expect(await chat(c3, "mujhe complaint karni hai")).toMatchObject({ handoff: true, handoffReason: "complaint" });

    const c4 = await conversation(sellerId, { customerHandle: "+923004444444", agentState: { greeted: true } });
    expect((await chat(c4, "samajh nahi aya")).handoff).toBe(false);
    expect(await chat(c4, "kya matlab?")).toMatchObject({ handoff: true, handoffReason: "repeated_confusion" });
  });

  it("greets on the first message; a bare salaam needs no model call", async () => {
    const sellerId = await seller(ALL_DAY, { greetingMessage: "Assalam o Alaikum! Hina Lawn House mein khush aamdeed." });
    const conv = await conversation(sellerId);
    const model = scripted([() => [text("should not be called")]]);
    const first = await chat(conv, "Assalam o Alaikum");
    expect(first).toMatchObject({ handoff: false, replies: [{ type: "text", text: "Assalam o Alaikum! Hina Lawn House mein khush aamdeed." }] });
    expect(model.doGenerateCalls).toHaveLength(0);

    scripted([() => [text("Ji, farmaiye!")]]);
    const second = await chat(conv, "salam");
    expect(texts(second)).toBe("Ji, farmaiye!");
  });

  it("prepends the greeting to the first real answer", async () => {
    const sellerId = await seller();
    const conv = await conversation(sellerId);
    scripted([() => [text("We deliver all over Pakistan.")]]);
    const res = await chat(conv, "do you deliver to Multan?");
    expect(res.replies.map((r) => (r.type === "text" ? r.text : ""))).toEqual(["Assalam o Alaikum! How can I help you today?", "We deliver all over Pakistan."]);
    expect((await Conversation.findById(conv._id).lean())?.language).toBe("en");
  });
});

describe("processInboundMessage — tools", () => {
  let sellerId: Types.ObjectId;
  beforeEach(async () => {
    sellerId = await seller();
  });

  it("answers product questions from searchProducts and records meta", async () => {
    await makeProduct(sellerId, { name: "Gulnar lawn suit", price: 3500, salePrice: 2999, stockQuantity: 4, variants: [{ name: "Size", options: ["S", "M", "L"], priceModifier: 0 }] });
    const conv = await conversation(sellerId, { agentState: { greeted: true } });
    const model = scripted([
      () => [call("searchProducts", { query: "lawn suit" })],
      (o) => {
        const p = toolValue<{ products: { name: string; price: number }[] }>(o).products[0];
        return [text(`${p.name} abhi sale par ${p.price} rupees ka hai.`)];
      },
    ]);
    const res = await chat(conv, "ye lawn suit kitne ka hai");
    expect(texts(res)).toBe("Gulnar lawn suit abhi sale par Rs 2,999 ka hai.");
    expect(res.handoff).toBe(false);
    expect(res.meta).toMatchObject({ path: "model", provider: "mock-provider", model: "scripted", language: "roman_ur", guard: { regenerated: false, fallback: false } });
    expect((res.meta?.toolCalls as { name: string }[]).map((t) => t.name)).toEqual(["searchProducts"]);
    expect((res.meta?.usage as { totalTokens: number }).totalTokens).toBeGreaterThan(0);
    // The system prompt carries the language and the no-invention rule.
    const system = model.doGenerateCalls[0].prompt.find((m) => m.role === "system");
    expect(system?.content).toContain("Reply language code: roman_ur");
    expect(system?.content).toContain("Never invent prices");
  });

  it("works without an AI key: the demo brain searches products for real", async () => {
    await makeProduct(sellerId, { name: "Chikankari kurta", price: 4200 });
    const conv = await conversation(sellerId, { agentState: { greeted: true } });
    const res = await chat(conv, "chikankari kurta kitne ka hai?");
    expect(texts(res)).toContain("Chikankari kurta — Rs 4,200");
    expect(res.meta).toMatchObject({ demo: true, provider: "mock", model: "karobar-demo-agent" });
  });

  it("demo brain: books from the order form it asks for, after a YES", async () => {
    const product = await makeProduct(sellerId, { name: "Printed lawn 2pc", price: 2800, stockQuantity: 10 });
    const conv = await conversation(sellerId, { language: "roman_ur", agentState: { greeted: true } });
    expect(texts(await chat(conv, "order karna hai"))).toMatch(/Product:[\s\S]*Naam:[\s\S]*Address:[\s\S]*City:/);
    const quote = await chat(conv, "Product: Printed lawn 2pc x2\nNaam: Sana Test\nAddress: House 4, Street 9, Gulberg\nCity: Lahore");
    expect(texts(quote)).toContain("Rs 5,600");
    expect(await Order.countDocuments({ sellerId })).toBe(0);
    const placed = await chat(conv, "haan");
    expect(texts(placed)).toMatch(/KRB-1001/);
    const order = await Order.findOne({ sellerId }).lean();
    expect(order).toMatchObject({ total: 5600, channel: "whatsapp", createdBy: { type: "agent" } });
    expect(order?.shippingAddress).toMatchObject({ line1: "House 4, Street 9, Gulberg", city: "Lahore" });
    expect((await Product.findById(product._id).lean())?.stockQuantity).toBe(8);
  });

  it("a customer named Agent can order: their name never triggers a handoff", async () => {
    await makeProduct(sellerId, { name: "Printed lawn 3pc", price: 3000, stockQuantity: 5 });
    const conv = await conversation(sellerId, { customerName: "Ali Agent", language: "roman_ur", agentState: { greeted: true } });
    const hello = await chat(conv, "Ali Agent here, Printed lawn 3pc kitne ka hai?");
    expect(hello.handoff).toBe(false);
    const quote = await chat(conv, "Product: Printed lawn 3pc\nNaam: Ali Agent\nAddress: House 4, Street 9, Gulberg\nCity: Lahore");
    expect(quote.handoff).toBe(false);
    expect(texts(quote)).toContain("Rs 3,000");
  });

  it("demo brain: never forwards a tool's instructions to the customer (shop closed)", async () => {
    const closedSeller = await seller(NINE_TO_NINE);
    await makeProduct(closedSeller, { name: "Printed lawn 2pc", price: 2800 });
    const conv = await conversation(closedSeller, { language: "en", agentState: { greeted: true, closedNoticeFor: "x" } });
    const res = await chat(conv, "Product: Printed lawn 2pc\nName: Night Owl\nAddress: House 1, Street 2\nCity: Lahore", new Date("2026-12-07T18:00:00Z"));
    expect(res).toMatchObject({ handoff: true, handoffReason: "order_while_closed" });
    expect(texts(res)).toMatch(/details are saved/);
    expect(texts(res)).not.toMatch(/Tell the customer|Ask the customer|Offer /);
    expect(await Order.countDocuments({ sellerId: closedSeller })).toBe(0);
  });

  it("demo brain: parses the order form (quantity, size, Urdu labels) and ignores half-filled forms", () => {
    expect(parseDemoOrderForm("Product: 3 x Kurta\nSize: M\nName: Ali\nPata: Flat 2, Block B\nSheher: Karachi")).toEqual({
      product: "Kurta",
      quantity: 3,
      variant: "M",
      customerName: "Ali",
      address: "Flat 2, Block B",
      city: "Karachi",
    });
    expect(parseDemoOrderForm("Product: Kurta; Naam: Ali; Address: Street 5; City: Multan")).toMatchObject({ product: "Kurta", quantity: 1, city: "Multan" });
    expect(parseDemoOrderForm("Product: Kurta\nName: Ali")).toBeNull();
  });

  it("suggests alternatives when the product is out of stock", async () => {
    const cat = await Category.create({ sellerId, name: "Lawn", slug: "lawn" });
    await makeProduct(sellerId, { name: "Firdous lawn print", stockQuantity: 0, categoryId: cat._id });
    await makeProduct(sellerId, { name: "Sapphire lawn three piece", price: 4500, stockQuantity: 6, categoryId: cat._id });
    const conv = await conversation(sellerId, { language: "en", agentState: { greeted: true } });
    const res = await chat(conv, "firdous print");
    expect(texts(res)).toContain("out of stock");
    expect(texts(res)).toContain("Sapphire lawn three piece — Rs 4,500");
    expect((res.meta?.toolCalls as { name: string }[]).map((t) => t.name)).toEqual(["searchProducts", "suggestAlternatives"]);
  });

  it("books an order end to end after the customer confirms the summary", async () => {
    const product = await makeProduct(sellerId, { name: "Khaddar shawl", price: 2200, stockQuantity: 5, variants: [{ name: "Color", options: ["Black", "Maroon"], priceModifier: 300 }] });
    const conv = await conversation(sellerId, { agentState: { greeted: true } });
    const details = { customerName: "Ayesha Khan", address: "House 12, Street 4, DHA Phase 5", city: "Karachi", items: [{ productId: product._id.toString(), variant: "maroon", quantity: 2 }] };

    // Turn 1: summary only (and a same-turn "confirmed" call is ignored).
    scripted([
      () => [call("createOrder", details)],
      () => [call("createOrder", { ...details, confirmed: true })],
      (o) => {
        const s = toolValue<{ summary: { totalText: string } }>(o).summary;
        return [text(`Total ${s.totalText}. Reply YES to confirm.`)];
      },
    ]);
    const t1 = await chat(conv, "2 maroon shawl bhej dein, Ayesha Khan, House 12 Street 4 DHA Phase 5 Karachi");
    expect(texts(t1)).toBe("Total Rs 5,000. Reply YES to confirm.");
    expect(await Order.countDocuments({ sellerId })).toBe(0);

    // Turn 2: the customer says yes → the order is placed through the order service.
    scripted([
      () => [call("createOrder", { ...details, confirmed: true })],
      (o) => {
        const r = toolValue<{ orderNumber: string; totalText: string }>(o);
        return [text(`Order ${r.orderNumber} lag gaya! Total ${r.totalText}.`)];
      },
    ]);
    const t2 = await chat(conv, "haan ji");
    expect(texts(t2)).toBe("Order KRB-1001 lag gaya! Total Rs 5,000.");
    expect(t2.handoff).toBe(false);

    const order = await Order.findOne({ sellerId }).lean();
    expect(order).toMatchObject({ orderNumber: "KRB-1001", channel: "whatsapp", total: 5000, status: "pending", stockReserved: true, paymentMethod: "cod" });
    expect(order?.conversationId?.toString()).toBe(conv._id.toString());
    expect(order?.createdBy.type).toBe("agent");
    expect(order?.customerSnapshot.phone).toBe(PHONE);
    expect(order?.items[0]).toMatchObject({ unitPrice: 2500, quantity: 2, variantSelection: [{ name: "Color", option: "Maroon" }] });
    expect((await Product.findById(product._id).lean())?.stockQuantity).toBe(3);
    const saved = await Conversation.findById(conv._id).lean();
    expect(saved?.orderIds.map(String)).toEqual([order?._id.toString()]);
    expect(saved?.customerId?.toString()).toBe(order?.customerId.toString());
    expect((saved?.agentState as { pendingOrder?: unknown }).pendingOrder).toBeNull();
    expect(await Notification.countDocuments({ sellerId, type: "new_order" })).toBe(1);
  });

  it("books straight away when confirm-before-order is off, once per turn", async () => {
    await AgentSettings.updateOne({ sellerId }, { $set: { confirmBeforeOrder: false } }, { upsert: true });
    const product = await makeProduct(sellerId, { price: 1500 });
    const conv = await conversation(sellerId, { channelType: "instagram", customerHandle: "ig_778899", agentState: { greeted: true } });
    const details = { customerName: "Bilal Ahmed", phone: "0321 7654321", address: "Flat 3, Block B, Gulshan", city: "Karachi", items: [{ productId: product._id.toString(), quantity: 1 }] };
    scripted([() => [call("createOrder", details)], () => [call("createOrder", details)], (o) => [text(`Done: ${toolValue<{ orderNumber: string }>(o).orderNumber}`)]]);
    const res = await chat(conv, "order please");
    expect(texts(res)).toBe("Done: KRB-1001");
    expect(await Order.countDocuments({ sellerId })).toBe(1);
    expect((await Order.findOne({ sellerId }).lean())?.channel).toBe("instagram");
  });

  it("maps order errors to helpful replies (COD limit, out of stock, blocked customer)", async () => {
    await AgentSettings.updateOne({ sellerId }, { $set: { confirmBeforeOrder: false } }, { upsert: true });
    const { User } = await import("@/models/User");
    await User.updateOne({ _id: sellerId }, { $set: { "settings.codLimit": 4000 } });
    const pricey = await makeProduct(sellerId, { price: 3000, stockQuantity: 10 });
    const last = await makeProduct(sellerId, { price: 900, stockQuantity: 1 });
    const conv = await conversation(sellerId, { agentState: { greeted: true } });
    const base = { customerName: "Sana Malik", address: "House 5, Street 2, Gulberg", city: "Lahore" };
    const echo: Step = (o) => [text(String(toolValue(o).message))];

    scripted([() => [call("createOrder", { ...base, items: [{ productId: pricey._id.toString(), quantity: 2 }] })], echo]);
    const cod = await chat(conv, "2 chahiye");
    expect(texts(cod)).toContain("Cash on delivery is only for orders up to Rs 4,000");
    expect(cod.meta?.toolCalls).toMatchObject([{ name: "createOrder", ok: false, code: "COD_LIMIT" }]);

    scripted([() => [call("createOrder", { ...base, items: [{ productId: last._id.toString(), quantity: 3 }] })], echo]);
    const oos = await chat(conv, "3 chahiye");
    expect(texts(oos)).toContain("Only 1 left");
    expect(oos.meta?.toolCalls).toMatchObject([{ code: "OUT_OF_STOCK" }]);

    const customer = await createCustomer(sellerId, { name: "Sana Malik", phone: PHONE });
    await setCustomerBlocked(sellerId, customer.id, { blocked: true, reason: "Refused 3 parcels" });
    scripted([() => [call("createOrder", { ...base, items: [{ productId: last._id.toString(), quantity: 1 }] })], () => [text("Our team will contact you about this order.")]]);
    const blocked = await chat(conv, "1 chahiye");
    expect(blocked).toMatchObject({ handoff: true, handoffReason: "customer_blocked" });
    expect(await Order.countDocuments({ sellerId })).toBe(0);
  });

  it("looks up order status by number and by the customer's phone", async () => {
    const product = await makeProduct(sellerId, { name: "Kids kurta", price: 1800 });
    const order = await createOrder(sellerId, orderInput([{ productId: product._id.toString(), quantity: 1 }], { customer: { name: "Sana Malik", phone: "0300 1234567" } }), sellerActor(sellerId));
    await Order.updateOne({ _id: order.id }, { $set: { status: "shipped", courier: "tcs", trackingNumber: "TCS778899" } });

    // By phone (WhatsApp number), demo brain.
    const conv = await conversation(sellerId, { agentState: { greeted: true } });
    const byPhone = await chat(conv, "mera order kahan hai?");
    expect(texts(byPhone)).toContain("KRB-1001: Shipped — on the way");
    expect(texts(byPhone)).toContain("TCS tracking number TCS778899");
    expect((await Conversation.findById(conv._id).lean())?.customerId?.toString()).toBe(order.customer.id);

    // By number, from Instagram (no phone).
    const ig = await conversation(sellerId, { channelType: "instagram", customerHandle: "ig_123", agentState: { greeted: true } });
    const byNumber = await chat(ig, "KRB-1001 ka status kya hai");
    expect(texts(byNumber)).toContain("KRB-1001: Shipped");
    expect(texts(byNumber)).toContain("Rs 1,800");

    // From a different WhatsApp number: status only, no items or amounts.
    const stranger = await conversation(sellerId, { customerHandle: "+923459876543", agentState: { greeted: true } });
    const other = await chat(stranger, "KRB-1001 ka status?");
    expect(texts(other)).toContain("KRB-1001: Shipped");
    expect(texts(other)).not.toContain("Kids kurta");
    expect(texts(other)).not.toContain("Rs");

    const missing = await chat(ig, "where is my order KRB-1999");
    expect(texts(missing)).toContain("No order KRB-1999 found");
  });

  it("catches a hallucinated price: regenerates once, then falls back and hands off", async () => {
    await makeProduct(sellerId, { name: "Velvet shawl", price: 3000 });
    const conv = await conversation(sellerId, { language: "en", agentState: { greeted: true } });

    const fixed = scripted([() => [call("searchProducts", { query: "velvet shawl" })], () => [text("It's Rs 2,800 today.")], () => [text("It's Rs 3,000.")]]);
    const ok = await chat(conv, "velvet shawl price?");
    expect(texts(ok)).toBe("It's Rs 3,000.");
    expect(ok.meta).toMatchObject({ guard: { regenerated: true, fallback: false }, guardFirstUnknown: [2800] });
    const correction = fixed.doGenerateCalls[2].prompt.at(-1);
    expect(JSON.stringify(correction)).toContain("[System check]");

    scripted([() => [call("searchProducts", { query: "velvet shawl" })], () => [text("Only PKR 2500!")], () => [text("Fine, Rs 2,700 then.")]]);
    const bad = await chat(conv, "velvet shawl price?");
    expect(texts(bad)).toBe(PHRASES.priceFallback.en);
    expect(bad).toMatchObject({ handoff: true, handoffReason: "price_check_failed", meta: { guard: { regenerated: true, fallback: true } } });
  });

  it("hands off when the model fails", async () => {
    const conv = await conversation(sellerId, { language: "en", agentState: { greeted: true } });
    setChatModelForTests(new MockLanguageModelV4({ doGenerate: async () => { throw new Error("provider down"); } }));
    const res = await chat(conv, "hello there, any new arrivals?");
    expect(res).toMatchObject({ handoff: true, handoffReason: "ai_error", replies: [{ type: "text", text: PHRASES.errorFallback.en }] });
  });
});

describe("tools are scoped to the seller", () => {
  it("never sees another seller's products or orders", async () => {
    const a = await seller();
    const b = await seller();
    const theirs = await makeProduct(b, { name: "Secret bridal lehnga", price: 9000 });
    await createOrder(b, orderInput([{ productId: theirs._id.toString(), quantity: 1 }]), agentActor);

    const ctx: AgentToolContext = {
      sellerId: a,
      channelType: "whatsapp",
      customerHandle: "+923001112223",
      conversationId: null,
      test: false,
      agentName: "Bot",
      canCreateOrders: true,
      confirmBeforeOrder: false,
      shopOpen: true,
      nextOpenLabel: null,
      turnId: "t1",
      snapshot: { id: null, language: null, addressHint: null, agentState: {}, customerId: null, orderIds: [] },
      state: {},
      turn: { handoffReason: null, toolCalls: [], outputs: [], createdOrder: null, orderIds: [], customerId: null },
    };
    const tools = buildAgentTools(ctx);
    const opts = { toolCallId: "x", messages: [] } as never;
    const run = <T,>(t: { execute?: unknown }, input: unknown) => (t.execute as (i: unknown, o: unknown) => Promise<T>)(input, opts);

    expect(await run<{ products: unknown[] }>(tools.searchProducts, { query: "bridal lehnga" })).toMatchObject({ products: [] });
    expect(await run(tools.getProduct, { productId: theirs._id.toString() })).toMatchObject({ ok: false, code: "PRODUCT_NOT_FOUND" });
    expect(await run(tools.suggestAlternatives, { productId: theirs._id.toString() })).toMatchObject({ alternatives: [] });
    expect(await run(tools.getOrderStatus, { orderNumber: "KRB-1001" })).toMatchObject({ ok: false, code: "ORDER_NOT_FOUND" });
    expect(await run(tools.getOrderStatus, { phone: "0300 1112223" })).toMatchObject({ ok: false, code: "NO_ORDERS" });
    expect(await run(tools.createOrder, { customerName: "X Y", address: "House 1, Street 1", city: "Lahore", items: [{ productId: theirs._id.toString(), quantity: 1 }], paymentMethod: "cod" })).toMatchObject({
      ok: false,
      code: "PRODUCT_NOT_FOUND",
    });
    expect(await Order.countDocuments({ sellerId: a })).toBe(0);
  });
});
