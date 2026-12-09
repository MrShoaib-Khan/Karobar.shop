/**
 * "Ask anything about your store" — the seller's dashboard assistant. Read-only tools over the
 * seller's own orders, products and agent activity; every number comes from the database.
 */
import { generateText, isStepCount, tool, type ModelMessage } from "ai";
import type { LanguageModelV4CallOptions, LanguageModelV4Content } from "@ai-sdk/provider";
import { Types } from "mongoose";
import { z } from "zod";

import { ORDER_STATUSES, ORDER_STATUS_LABELS, type OrderStatus } from "@/constants/orders";
import { call, createDemoAgentModel, lastToolResults, lastUserText, text } from "@/lib/agent/demo-model";
import { normalizeRupees } from "@/lib/agent/guard";
import { getAiStatus, getChatModel } from "@/lib/ai/provider";
import { enforceRateLimit } from "@/lib/rate-limit";
import { connectDB } from "@/lib/db";
import { Message } from "@/models/Message";
import { Order, type IOrder } from "@/models/Order";
import { Product } from "@/models/Product";
import { User } from "@/models/User";
import { getOrderByNumber } from "@/services/orders";
import { displayPhone, formatDate, formatRs, itemLabel, pkToday } from "@/services/orders/format";
import { assistantQuestionSchema, type AssistantQuestionInput } from "@/validators/agent";

import { PERIODS, periodRange, type Period } from "./periods";

export const ASSISTANT_PER_MINUTE = 30;

type Oid = Types.ObjectId | string;
const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);
const periodSchema = z.enum(PERIODS).default("today");

// ---------------------------------------------------------------------------
// Read-only queries (also used directly by tests)
// ---------------------------------------------------------------------------

export async function salesSummary(sellerId: Oid, period: Period, now = new Date()) {
  await connectDB();
  const { from, to, label } = periodRange(period, now);
  const rows = await Order.aggregate<{ _id: boolean; n: number; value: number }>([
    { $match: { sellerId: oid(sellerId), createdAt: { $gte: from, $lt: to } } },
    { $group: { _id: { $eq: ["$status", "cancelled"] }, n: { $sum: 1 }, value: { $sum: "$total" } } },
  ]);
  const live = rows.find((r) => r._id === false);
  const cancelled = rows.find((r) => r._id === true);
  const orders = live?.n ?? 0;
  const sales = live?.value ?? 0;
  return { period: label, orders, sales, salesText: formatRs(sales), averageOrder: orders ? Math.round(sales / orders) : 0, cancelledOrders: cancelled?.n ?? 0, note: "Sales = total of orders placed in the period, cancelled orders excluded." };
}

export async function orderCounts(sellerId: Oid, period: Period | "all", now = new Date()) {
  await connectDB();
  const match: Record<string, unknown> = { sellerId: oid(sellerId) };
  let label = "All time";
  if (period !== "all") {
    const r = periodRange(period, now);
    match.createdAt = { $gte: r.from, $lt: r.to };
    label = r.label;
  }
  const rows = await Order.aggregate<{ _id: OrderStatus; n: number }>([{ $match: match }, { $group: { _id: "$status", n: { $sum: 1 } } }]);
  const counts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as Record<OrderStatus, number>;
  for (const r of rows) counts[r._id] = r.n;
  return { period: label, total: rows.reduce((s, r) => s + r.n, 0), byStatus: ORDER_STATUSES.map((s) => ({ status: s, label: ORDER_STATUS_LABELS[s], count: counts[s] })) };
}

export async function lowStockProducts(sellerId: Oid) {
  await connectDB();
  const rows = await Product.find(
    { sellerId: oid(sellerId), archivedAt: null, status: { $ne: "draft" }, $expr: { $lte: ["$stockQuantity", "$lowStockThreshold"] } },
    { name: 1, stockQuantity: 1, lowStockThreshold: 1 }
  )
    .sort({ stockQuantity: 1, name: 1 })
    .limit(10)
    .lean();
  return { count: rows.length, products: rows.map((p) => ({ id: p._id.toString(), name: p.name, stock: p.stockQuantity, outOfStock: p.stockQuantity <= 0 })) };
}

export async function topProducts(sellerId: Oid, period: Period, limit = 5, now = new Date()) {
  await connectDB();
  const { from, to, label } = periodRange(period, now);
  const rows = await Order.aggregate<{ _id: Types.ObjectId; name: string; quantity: number; sales: number }>([
    { $match: { sellerId: oid(sellerId), status: { $ne: "cancelled" }, createdAt: { $gte: from, $lt: to } } },
    { $unwind: "$items" },
    { $group: { _id: "$items.productId", name: { $last: "$items.name" }, quantity: { $sum: "$items.quantity" }, sales: { $sum: "$items.lineTotal" } } },
    { $sort: { quantity: -1, sales: -1 } },
    { $limit: Math.min(Math.max(limit, 1), 10) },
  ]);
  return { period: label, products: rows.map((r) => ({ name: r.name, quantitySold: r.quantity, sales: r.sales, salesText: formatRs(r.sales) })) };
}

export async function findOrderForSeller(sellerId: Oid, orderNumber: string) {
  const o = await getOrderByNumber(oid(sellerId), orderNumber);
  if (!o) return { found: false, message: `No order ${orderNumber}` };
  return {
    found: true,
    orderNumber: o.orderNumber,
    status: ORDER_STATUS_LABELS[o.status],
    customer: o.customer.name,
    phone: o.customer.phone ? displayPhone(o.customer.phone) : null,
    city: o.shippingAddress.city,
    items: o.items.map((i) => `${i.quantity}× ${itemLabel(i)}`).join(", "),
    total: o.total,
    totalText: formatRs(o.total),
    payment: `${o.paymentMethod} (${o.paymentStatus})`,
    channel: o.channel,
    placedOn: formatDate(o.createdAt),
    tracking: o.trackingNumber ? `${o.courier ?? ""} ${o.trackingNumber}`.trim() : null,
  };
}

export async function agentActivity(sellerId: Oid, period: Period, now = new Date()) {
  await connectDB();
  const { from, to, label } = periodRange(period, now);
  const seller = oid(sellerId);
  const [messages, orders] = await Promise.all([
    Message.countDocuments({ sellerId: seller, direction: "outbound", sender: "agent", createdAt: { $gte: from, $lt: to } }),
    Order.find({ sellerId: seller, "createdBy.type": "agent", createdAt: { $gte: from, $lt: to } }, { total: 1, status: 1 }).lean<Pick<IOrder, "total" | "status">[]>(),
  ]);
  const value = orders.filter((o) => o.status !== "cancelled").reduce((s, o) => s + o.total, 0);
  return { period: label, messagesHandled: messages, ordersBooked: orders.length, ordersValue: value, ordersValueText: formatRs(value) };
}

// ---------------------------------------------------------------------------
// Tools + demo model
// ---------------------------------------------------------------------------

function assistantTools(sellerId: Types.ObjectId, now: Date, log: { name: string; input: unknown }[]) {
  const logged =
    <I, O>(name: string, fn: (input: I) => Promise<O>) =>
    async (input: I) => {
      log.push({ name, input });
      return fn(input);
    };
  return {
    salesSummary: tool({
      description: "Number of orders and total sales (PKR) for a period, excluding cancelled orders.",
      inputSchema: z.object({ period: periodSchema }),
      execute: logged("salesSummary", async ({ period }: { period: Period }) => salesSummary(sellerId, period, now)),
    }),
    orderCounts: tool({
      description: "How many orders are in each status (pending, confirmed, shipped…), for a period or all time.",
      inputSchema: z.object({ period: z.enum([...PERIODS, "all"]).default("all") }),
      execute: logged("orderCounts", async ({ period }: { period: Period | "all" }) => orderCounts(sellerId, period, now)),
    }),
    lowStockProducts: tool({
      description: "Products that are low on stock or out of stock.",
      inputSchema: z.object({}),
      execute: logged("lowStockProducts", async () => lowStockProducts(sellerId)),
    }),
    topProducts: tool({
      description: "Best-selling products by quantity for a period.",
      inputSchema: z.object({ period: periodSchema, limit: z.number().int().min(1).max(10).default(5) }),
      execute: logged("topProducts", async ({ period, limit }: { period: Period; limit: number }) => topProducts(sellerId, period, limit, now)),
    }),
    findOrder: tool({
      description: "Look up one order by its number, e.g. KRB-1042.",
      inputSchema: z.object({ orderNumber: z.string().max(30) }),
      execute: logged("findOrder", async ({ orderNumber }: { orderNumber: string }) => findOrderForSeller(sellerId, orderNumber)),
    }),
    agentActivity: tool({
      description: "How many customer messages the AI agent answered and how many orders it booked in a period.",
      inputSchema: z.object({ period: periodSchema }),
      execute: logged("agentActivity", async ({ period }: { period: Period }) => agentActivity(sellerId, period, now)),
    }),
  };
}

function detectPeriod(q: string, fallback: Period): Period {
  if (/yesterday|\bkal\b/i.test(q)) return "yesterday";
  if (/last 7|7 days|saat din/i.test(q)) return "last_7_days";
  if (/week|hafta|hafte/i.test(q)) return "this_week";
  if (/last 30|30 days/i.test(q)) return "last_30_days";
  if (/month|mahina|mahine/i.test(q)) return "this_month";
  if (/today|\baaj\b/i.test(q)) return "today";
  return fallback;
}

type Json = Record<string, unknown>;

function demoAssistantAnswer(toolName: string, v: Json): string {
  switch (toolName) {
    case "salesSummary":
      return `${v.period}: ${v.orders} order${v.orders === 1 ? "" : "s"}, sales ${formatRs(Number(v.sales))}${Number(v.orders) ? ` (average ${formatRs(Number(v.averageOrder))})` : ""}.${Number(v.cancelledOrders) ? ` ${v.cancelledOrders} cancelled.` : ""}`;
    case "orderCounts": {
      const by = (v.byStatus as { label: string; count: number }[]).filter((s) => s.count > 0);
      return by.length ? `${v.period}: ${v.total} orders — ${by.map((s) => `${s.label} ${s.count}`).join(", ")}.` : `${v.period}: no orders yet.`;
    }
    case "lowStockProducts": {
      const list = v.products as { name: string; stock: number }[];
      return list.length ? `${list.length} product${list.length === 1 ? " is" : "s are"} low on stock:\n${list.map((p) => `• ${p.name} — ${p.stock <= 0 ? "out of stock" : `${p.stock} left`}`).join("\n")}` : "Nothing is low on stock right now.";
    }
    case "topProducts": {
      const list = v.products as { name: string; quantitySold: number; sales: number }[];
      return list.length ? `Best sellers (${String(v.period).toLowerCase()}):\n${list.map((p, i) => `${i + 1}. ${p.name} — ${p.quantitySold} sold, ${formatRs(p.sales)}`).join("\n")}` : `No sales ${String(v.period).toLowerCase()} yet.`;
    }
    case "findOrder":
      return v.found ? `${v.orderNumber} — ${v.status}. ${v.customer}${v.city ? `, ${v.city}` : ""}. ${v.items}. Total ${formatRs(Number(v.total))}. Placed ${v.placedOn}.${v.tracking ? ` Tracking ${v.tracking}.` : ""}` : String(v.message ?? "Order not found.");
    case "agentActivity":
      return `${v.period}: your AI agent answered ${v.messagesHandled} message${v.messagesHandled === 1 ? "" : "s"} and booked ${v.ordersBooked} order${v.ordersBooked === 1 ? "" : "s"} (${formatRs(Number(v.ordersValue))}).`;
    default:
      return "Done.";
  }
}

/** Keyword routing for the no-key demo mode. */
export function demoAssistantStep(options: LanguageModelV4CallOptions): LanguageModelV4Content[] {
  const results = lastToolResults(options.prompt);
  if (results.length) return [text(demoAssistantAnswer(results[0].toolName, (results[0].value ?? {}) as Json))];
  const q = lastUserText(options.prompt);
  const number = /KRB-?\s?(\d{3,})/i.exec(q)?.[1];
  if (number) return [call("findOrder", { orderNumber: `KRB-${number}` })];
  if (/low|stock|khatam|restock|finish|running out/i.test(q)) return [call("lowStockProducts", {})];
  if (/top|best|popular|zyada bik|most sold|selling/i.test(q)) return [call("topProducts", { period: detectPeriod(q, "last_30_days"), limit: 5 })];
  if (/\b(ai|agent|bot|messages?|chats?)\b/i.test(q)) return [call("agentActivity", { period: detectPeriod(q, "today") })];
  if (/pending|status|confirm|ship|deliver|cancel|how many orders|kitne order|orders?\b/i.test(q) && !/sale|revenue|earn|kamai|bikri/i.test(q)) {
    return [call("orderCounts", { period: /today|aaj|yesterday|kal|week|hafta|month|mahina|days/i.test(q) ? detectPeriod(q, "today") : "all" })];
  }
  if (/sale|sales|revenue|earn|income|kamai|bikri|business|kitna bika|how much/i.test(q)) return [call("salesSummary", { period: detectPeriod(q, "today") })];
  return [
    text(
      "I can tell you about your store: sales today or this week, orders by status, low-stock products, best sellers, AI agent activity, or any order by number (e.g. KRB-1001). (Demo mode — add an AI key for free-form questions.)"
    ),
  ];
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export async function askStoreAssistant(sellerId: Oid, raw: AssistantQuestionInput, now = new Date()) {
  const input = assistantQuestionSchema.parse(raw);
  const seller = oid(sellerId);
  await enforceRateLimit(`agent:assistant:${seller.toString()}`, ASSISTANT_PER_MINUTE, 60, "Slow down a little — try again in a minute.");
  await connectDB();
  const user = await User.findById(seller, { businessName: 1 }).lean();

  const started = Date.now();
  const log: { name: string; input: unknown }[] = [];
  const ai = getAiStatus();
  const model = ai.configured ? getChatModel() : createDemoAgentModel(demoAssistantStep, "karobar-demo-assistant");
  const instructions = [
    `You are the store assistant inside Karobar.shop for the owner of "${user?.businessName || "this shop"}", a small business in Pakistan.`,
    `Today is ${pkToday(now)} (Pakistan time).`,
    "Answer questions about their own store using the tools. Every number you give must come from a tool result — never estimate. Write money like \"Rs 2,500\".",
    "Keep answers short and plain (2–6 lines). If a question isn't about the store, say what you can help with: sales, orders, stock, best sellers, AI agent activity, a specific order.",
    "Reply in the language of the question (English or Roman Urdu).",
  ].join("\n");
  const messages: ModelMessage[] = [
    ...input.history.map((h) => ({ role: h.role, content: h.text }) as ModelMessage),
    { role: "user", content: input.question },
  ];

  try {
    const r = await generateText({
      model,
      instructions,
      messages,
      tools: assistantTools(seller, now, log),
      stopWhen: isStepCount(5),
      maxOutputTokens: 2048,
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(40_000),
    });
    const answer = normalizeRupees(r.text.trim()) || "Sorry, I couldn't work that out. Try asking about sales, orders or stock.";
    return {
      answer,
      meta: { provider: model.provider, model: model.modelId, demo: !ai.configured, toolCalls: log, usage: { inputTokens: r.totalUsage.inputTokens ?? 0, outputTokens: r.totalUsage.outputTokens ?? 0 }, durationMs: Date.now() - started },
    };
  } catch (error) {
    console.error("[agent] assistant failed:", error);
    return {
      answer: "Sorry, I couldn't answer right now. Please try again in a moment.",
      meta: { provider: model.provider, model: model.modelId, demo: !ai.configured, toolCalls: log, error: true, durationMs: Date.now() - started },
    };
  }
}

export type AssistantAnswer = Awaited<ReturnType<typeof askStoreAssistant>>;
