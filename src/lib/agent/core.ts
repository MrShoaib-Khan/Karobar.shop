/**
 * One agent turn: settings → spam limits → non-text messages → opening hours → handoff rules →
 * greeting → model with tools → price guard. Works against any ConversationStore, so the live
 * engine (Conversation/Message collections) and the settings-page playground run the same code.
 */
import { generateText, isStepCount, type ModelMessage } from "ai";
import type { Types } from "mongoose";

import type { ChannelType } from "@/constants/channels";
import { DEFAULT_TIMEZONE } from "@/constants/geo";
import { getAiStatus, getChatModel } from "@/lib/ai/provider";
import { connectDB } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import { rateLimit } from "@/lib/rate-limit";
import { User, type IUser } from "@/models/User";
import { getAgentSettings } from "@/services/agent/settings";
import { formatRs } from "@/services/orders/format";

import { createDemoAgentModel } from "./demo-model";
import type { InboundMessage, OutboundMessage, ProcessInboundResult } from "./engine";
import { amountsInText, checkAmounts, collectNumbers, normalizeRupees, type GuardResult } from "./guard";
import { CONFUSION_LIMIT, detectHandoff, isConfused, isSalutationOnly } from "./handoff";
import { shopHoursStatus, type ShopHoursStatus } from "./hours";
import { detectLanguage, PHRASES, pick, type ConversationLanguage } from "./language";
import { buildSystemPrompt } from "./prompt";
import type { AgentState, ConversationPatch, ConversationStore, HistoryItem } from "./store";
import { buildAgentTools, type AgentToolContext } from "./tools";

/** Earlier messages sent to the model. */
export const HISTORY_LIMIT = 20;
/** Model steps per attempt (tool call → result → … → text). */
export const MAX_STEPS = 6;
const MODEL_TIMEOUT_MS = 45_000;

export interface AgentTurnInput {
  sellerId: Types.ObjectId;
  channelType: ChannelType;
  customerHandle: string;
  customerName?: string | null;
  message: InboundMessage;
  store: ConversationStore;
  /** Unique per inbound message (the Message id when there is one). */
  turnId: string;
  now?: Date;
  /** Playground chat: separate spam counters, orders checked but never saved. */
  test?: boolean;
  /** Playground option: behave as if the shop were open. */
  ignoreHours?: boolean;
}

const textReply = (text: string): OutboundMessage => ({ type: "text", text });

/** History + the current message as model messages (consecutive same-role messages merged). */
export function toModelMessages(history: HistoryItem[], current: string): ModelMessage[] {
  const items: { role: "user" | "assistant"; text: string }[] = [];
  for (const h of [...history, { role: "customer" as const, text: current }]) {
    const role = h.role === "customer" ? "user" : "assistant";
    const text = h.role === "seller" ? `(Shop team) ${h.text}` : h.text;
    const last = items[items.length - 1];
    if (last && last.role === role) last.text += `\n${text}`;
    else items.push({ role, text });
  }
  while (items.length && items[0].role === "assistant") items.shift();
  return items.map((m) => ({ role: m.role, content: m.text }));
}

export async function runAgentTurn(input: AgentTurnInput): Promise<ProcessInboundResult> {
  const started = Date.now();
  const now = input.now ?? new Date();
  const test = Boolean(input.test);
  const { sellerId, channelType, customerHandle, message, store } = input;
  const meta: Record<string, unknown> = { engine: "karobar-agent/1", ...(test ? { test: true } : {}) };
  const result = (r: Omit<ProcessInboundResult, "meta">, extra: Record<string, unknown> = {}): ProcessInboundResult => ({
    ...r,
    handoffReason: r.handoff ? r.handoffReason ?? null : null,
    meta: { ...meta, ...extra, durationMs: Date.now() - started },
  });

  await connectDB();
  const settings = await getAgentSettings(sellerId);
  if (!settings.enabled) return result({ replies: [], handoff: true, handoffReason: "agent_disabled" }, { path: "disabled" });

  const snapshot = await store.load();
  if (!snapshot) return result({ replies: [], handoff: true, handoffReason: "conversation_not_found" }, { path: "no_conversation" });
  const state: AgentState = { ...(snapshot.agentState ?? {}) };
  const patch: ConversationPatch = {};

  // 1. Spam limits per customer: over the limit → silent, hand off once per window.
  const spamKey = `agent:${test ? "test:" : ""}${sellerId.toString()}:${channelType}:${customerHandle}`;
  const perMinute = settings.spamLimits?.perMinute ?? 20;
  const perDay = settings.spamLimits?.perDay ?? 200;
  const [minute, day] = await Promise.all([rateLimit(`${spamKey}:m`, perMinute, 60), rateLimit(`${spamKey}:d`, perDay, 24 * 60 * 60)]);
  if (!minute.allowed || !day.allowed) {
    const window = !day.allowed ? `d:${day.resetAt.toISOString()}` : `m:${minute.resetAt.toISOString()}`;
    if (state.spamHandoffFor === window) return result({ replies: [], handoff: false }, { path: "spam_silent" });
    await store.save({ agentState: { ...state, spamHandoffFor: window } });
    return result({ replies: [], handoff: true, handoffReason: "spam_limit" }, { path: "spam_limit" });
  }

  // 2. Language: the seller's fixed language, else this message's, else the conversation's.
  const caption = "caption" in message ? (message.caption ?? "").trim() : "";
  const rawText = message.type === "text" ? message.text.trim() : caption;
  const detected = detectLanguage(rawText);
  const fixed = settings.language !== "auto" ? settings.language : null;
  const language: ConversationLanguage | null = fixed ?? detected ?? snapshot.language ?? null;
  if (language && language !== snapshot.language) patch.language = language;
  meta.language = language;
  if (detected) meta.detectedLanguage = detected;

  const history = await store.history(HISTORY_LIMIT);
  const replies: OutboundMessage[] = [];
  const firstContact = !state.greeted && !history.some((h) => h.role !== "customer");
  const greet = () => {
    if (firstContact && !state.greeted) {
      replies.push(textReply(settings.greetingMessage));
      state.greeted = true;
    }
  };
  const finish = async (r: Omit<ProcessInboundResult, "meta" | "replies">, extra: Record<string, unknown>) => {
    await store.save({ ...patch, agentState: state });
    return result({ replies, ...r }, extra);
  };

  // 3. Messages the model can't read.
  if (message.type === "audio") {
    greet();
    replies.push(textReply(pick(PHRASES.voiceNote, language)));
    return finish({ handoff: false }, { path: "voice_note" });
  }
  if (message.type === "location") {
    patch.addressHint = {
      lat: message.latitude,
      lng: message.longitude,
      ...(message.name ? { label: message.name } : {}),
      ...(message.address ? { address: message.address } : {}),
    };
    greet();
    replies.push(textReply(pick(PHRASES.locationSaved, language)));
    return finish({ handoff: false }, { path: "location_pin" });
  }
  if (message.type === "unsupported" || (message.type !== "text" && !caption)) {
    greet();
    replies.push(textReply(pick(PHRASES.mediaAsk, language)));
    return finish({ handoff: false }, { path: "media" });
  }
  if (!rawText) return finish({ handoff: false }, { path: "empty" });
  const customerText = message.type === "text" ? rawText : `[Customer sent a ${message.type} (you can't see it) with the caption:] ${rawText}`;

  // 4. Opening hours (Pakistan time by default).
  const seller = await User.findById(sellerId, { businessName: 1, businessProfile: 1 }).lean<Pick<IUser, "businessName" | "businessProfile">>();
  const hours: ShopHoursStatus = input.ignoreHours
    ? { open: true, nextOpenAt: null, nextOpenLabel: null, closedPeriodKey: null }
    : shopHoursStatus(seller?.businessProfile?.operatingHours, now, seller?.businessProfile?.timezone || DEFAULT_TIMEZONE);
  meta.shopOpen = hours.open;
  if (!hours.open && state.closedNoticeFor !== hours.closedPeriodKey) {
    greet();
    replies.push(textReply(settings.closedMessage));
    state.closedNoticeFor = hours.closedPeriodKey;
  }

  // 5. Handoff rules.
  const rule = detectHandoff(rawText, settings.handoffKeywords, input.customerName);
  if (rule) {
    state.confusionCount = 0;
    replies.push(textReply(settings.handoffMessage));
    return finish({ handoff: true, handoffReason: rule }, { path: "handoff_rule" });
  }
  if (isConfused(rawText)) {
    state.confusionCount = (state.confusionCount ?? 0) + 1;
    if (state.confusionCount >= CONFUSION_LIMIT) {
      state.confusionCount = 0;
      replies.push(textReply(settings.handoffMessage));
      return finish({ handoff: true, handoffReason: "repeated_confusion" }, { path: "handoff_rule" });
    }
  } else {
    state.confusionCount = 0;
  }

  // 6. Greeting on the first message ("hi" alone needs nothing more).
  greet();
  if (replies.length && isSalutationOnly(rawText)) return finish({ handoff: false }, { path: "greeting" });

  // 7. The model, with tools.
  const customerPhone = channelType === "whatsapp" ? normalizePhone(customerHandle) : null;
  const ctx: AgentToolContext = {
    sellerId,
    channelType,
    customerHandle,
    conversationId: snapshot.id,
    test,
    agentName: settings.agentName,
    canCreateOrders: settings.canCreateOrders,
    confirmBeforeOrder: settings.confirmBeforeOrder,
    shopOpen: hours.open,
    nextOpenLabel: hours.nextOpenLabel,
    turnId: input.turnId,
    snapshot,
    state,
    turn: { handoffReason: null, toolCalls: [], outputs: [], createdOrder: null, orderIds: [], customerId: null },
  };
  const tools = buildAgentTools(ctx);
  const pendingQuote = state.pendingOrder?.quote ?? null;
  const instructions = buildSystemPrompt({
    agentName: settings.agentName,
    businessName: seller?.businessName ?? "",
    category: seller?.businessProfile?.category,
    city: seller?.businessProfile?.city,
    tone: settings.tone,
    language,
    channelType,
    customerName: input.customerName,
    customerPhone,
    hasLocationPin: Boolean(patch.addressHint ?? snapshot.addressHint),
    shopOpen: hours.open,
    nextOpenLabel: hours.nextOpenLabel,
    canCreateOrders: settings.canCreateOrders,
    confirmBeforeOrder: settings.confirmBeforeOrder,
    pendingOrder: pendingQuote,
    faqs: settings.faqs ?? [],
    instructions: settings.instructions,
    test,
  });

  const ai = getAiStatus();
  const model = ai.configured ? getChatModel() : createDemoAgentModel();
  meta.provider = model.provider;
  meta.model = model.modelId;
  if (!ai.configured) meta.demo = true;

  const baseAllowed = amountsInText(...(settings.faqs ?? []).map((f) => `${f.question} ${f.answer}`), settings.instructions);
  if (pendingQuote) collectNumbers(pendingQuote, baseAllowed);
  const allowedNow = () => {
    const set = new Set(baseAllowed);
    for (const out of ctx.turn.outputs) collectNumbers(out, set);
    return set;
  };

  const usage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  let steps = 0;
  const generate = async (messages: ModelMessage[]) => {
    const r = await generateText({
      model,
      instructions,
      messages,
      tools,
      stopWhen: isStepCount(MAX_STEPS),
      maxOutputTokens: 2048,
      maxRetries: 1,
      toolCallConcurrency: 1,
      abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
    });
    usage.inputTokens += r.totalUsage.inputTokens ?? 0;
    usage.outputTokens += r.totalUsage.outputTokens ?? 0;
    usage.totalTokens += r.totalUsage.totalTokens ?? 0;
    steps += r.steps.length;
    return r;
  };

  const messages = toModelMessages(history, customerText);
  let reply = "";
  let guard: GuardResult = { ok: true, amounts: [], unknown: [] };
  let regenerated = false;
  let fallback = false;
  let handoffReason: string | null = null;
  try {
    const first = await generate(messages);
    reply = normalizeRupees(first.text.trim());
    guard = checkAmounts(reply, allowedNow());
    if (!guard.ok) {
      // Regenerate once with a correction, then fall back to a safe reply.
      regenerated = true;
      const firstUnknown = guard.unknown;
      const correction: ModelMessage = {
        role: "user",
        content: `[System check] Your reply mentioned ${guard.unknown.map(formatRs).join(", ")}, which doesn't match any price or total returned by the tools. Never guess amounts: use the tools to get the exact figures, then write the reply to the customer again.`,
      };
      const second = await generate([...messages, ...first.responseMessages, correction]);
      reply = normalizeRupees(second.text.trim());
      guard = checkAmounts(reply, allowedNow());
      meta.guardFirstUnknown = firstUnknown;
      if (!guard.ok || !reply) {
        fallback = true;
        reply = pick(PHRASES.priceFallback, language);
        handoffReason = "price_check_failed";
      }
    }
    if (!reply) {
      if (ctx.turn.handoffReason) reply = settings.handoffMessage;
      else {
        fallback = true;
        reply = pick(PHRASES.errorFallback, language);
        handoffReason = "ai_error";
      }
    }
  } catch (error) {
    fallback = true;
    reply = pick(PHRASES.errorFallback, language);
    handoffReason = "ai_error";
    meta.error = error instanceof Error ? error.message.slice(0, 300) : "unknown error";
  }

  replies.push(textReply(reply));
  handoffReason = handoffReason ?? ctx.turn.handoffReason;

  if (ctx.turn.customerId && !snapshot.customerId) patch.customerId = ctx.turn.customerId;
  const [firstOrder, ...moreOrders] = ctx.turn.orderIds;
  if (firstOrder) patch.addOrderId = firstOrder;
  const response = await finish(
    { handoff: Boolean(handoffReason), handoffReason },
    {
      path: "model",
      toolCalls: ctx.turn.toolCalls,
      usage,
      steps,
      guard: { amounts: guard.amounts, unknown: guard.unknown, regenerated, fallback },
      ...(ctx.turn.orderIds.length ? { orderIds: ctx.turn.orderIds } : {}),
    }
  );
  for (const id of moreOrders) await store.save({ addOrderId: id });
  return response;
}
