/**
 * Where the engine reads and writes conversation state. Live chats use the Conversation and
 * Message collections; the settings-page playground uses an in-memory store so test chats never
 * reach the inbox.
 */
import { Types } from "mongoose";

import type { ConversationLanguage } from "@/constants/channels";
import { connectDB } from "@/lib/db";
import { Conversation } from "@/models/Conversation";
import { Message, type IMessage } from "@/models/Message";
import type { ILocationPin } from "@/models/shared";

/** Totals and lines of an order summary the customer was asked to confirm. */
export interface OrderQuote {
  items: { productId: string; name: string; options: { name: string; option: string }[]; quantity: number; unitPrice: number; lineTotal: number }[];
  subtotal: number;
  total: number;
  customerName: string;
  phone: string;
  address: string;
  city: string;
  paymentMethod: string;
  notes?: string;
}

/** The agent's working memory, kept on `Conversation.agentState`. */
export interface AgentState {
  greeted?: boolean;
  /** `closedPeriodKey` the closed message was sent for. */
  closedNoticeFor?: string | null;
  /** Rate-limit window the spam handoff was sent for. */
  spamHandoffFor?: string | null;
  /** Confused messages in a row. */
  confusionCount?: number;
  /** Summary waiting for the customer's "yes" (confirm-before-order). */
  pendingOrder?: { key: string; quote: OrderQuote; turnId: string; at: string } | null;
  /** Order details collected while the shop was closed. */
  closedOrderRequest?: OrderQuote | null;
}

export interface ConversationSnapshot {
  id: string | null;
  language: ConversationLanguage | null;
  addressHint: ILocationPin | null;
  agentState: AgentState;
  customerId: string | null;
  orderIds: string[];
}

export interface HistoryItem {
  role: "customer" | "agent" | "seller";
  text: string;
}

export interface ConversationPatch {
  language?: ConversationLanguage | null;
  addressHint?: ILocationPin | null;
  agentState?: AgentState;
  customerId?: string | null;
  addOrderId?: string;
}

export interface ConversationStore {
  load(): Promise<ConversationSnapshot | null>;
  /** Up to `limit` earlier messages, oldest first, without the message being processed now. */
  history(limit: number): Promise<HistoryItem[]>;
  save(patch: ConversationPatch): Promise<void>;
}

/** How a stored message reads in the model's history. */
export function messageAsText(m: Pick<IMessage, "type" | "text" | "media" | "location" | "template">): string {
  switch (m.type) {
    case "text":
    case "interactive":
      return m.text ?? "";
    case "audio":
      return "[voice note]";
    case "image":
    case "video":
    case "document":
      return `[${m.type}${m.media?.caption ? `: ${m.media.caption}` : ""}]`;
    case "location":
      return `[location pin${m.location?.address ? `: ${m.location.address}` : m.location?.label ? `: ${m.location.label}` : ""}]`;
    case "template":
      return m.text ?? `[template ${m.template?.name ?? ""}]`;
    default:
      return m.text ?? "[unsupported message]";
  }
}

/** Conversation + Message collections (live WhatsApp / Instagram chats). */
export function mongoConversationStore(sellerId: Types.ObjectId, conversationId: Types.ObjectId, currentMessageId?: Types.ObjectId | null, currentText?: string | null): ConversationStore {
  return {
    async load() {
      await connectDB();
      const c = await Conversation.findOne({ _id: conversationId, sellerId }).lean();
      if (!c) return null;
      return {
        id: c._id.toString(),
        language: c.language ?? null,
        addressHint: c.addressHint ?? null,
        agentState: (c.agentState as AgentState | null) ?? {},
        customerId: c.customerId?.toString() ?? null,
        orderIds: (c.orderIds ?? []).map((id) => id.toString()),
      };
    },

    async history(limit) {
      const rows = await Message.find({ sellerId, conversationId }, { direction: 1, sender: 1, type: 1, text: 1, media: 1, location: 1, template: 1 })
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit + 1)
        .lean<IMessage[]>();
      let list = rows;
      if (currentMessageId) {
        list = rows.filter((m) => !m._id.equals(currentMessageId));
      } else if (rows[0]?.direction === "inbound" && (rows[0].text ?? null) === (currentText ?? null)) {
        // The channels layer stored the message before calling the engine.
        list = rows.slice(1);
      }
      return list
        .slice(0, limit)
        .reverse()
        .map((m) => ({
          role: m.direction === "inbound" ? "customer" : m.sender === "seller" ? "seller" : "agent",
          text: messageAsText(m),
        }) satisfies HistoryItem)
        .filter((m) => m.text.trim().length > 0);
    },

    async save(patch) {
      const set: Record<string, unknown> = {};
      if (patch.language !== undefined) set.language = patch.language;
      if (patch.addressHint !== undefined) set.addressHint = patch.addressHint;
      if (patch.agentState !== undefined) set.agentState = patch.agentState;
      if (patch.customerId !== undefined) set.customerId = patch.customerId ? new Types.ObjectId(patch.customerId) : null;
      const update: Record<string, unknown> = {};
      if (Object.keys(set).length) update.$set = set;
      if (patch.addOrderId) update.$addToSet = { orderIds: new Types.ObjectId(patch.addOrderId) };
      if (!Object.keys(update).length) return;
      await Conversation.updateOne({ _id: conversationId, sellerId }, update);
    },
  };
}

/** In-memory store (playground / tests). `state` is mutated in place. */
export function memoryConversationStore(state: { snapshot: ConversationSnapshot; history: HistoryItem[] }): ConversationStore {
  return {
    async load() {
      return state.snapshot;
    },
    async history(limit) {
      return state.history.slice(-limit);
    },
    async save(patch) {
      const s = state.snapshot;
      if (patch.language !== undefined) s.language = patch.language;
      if (patch.addressHint !== undefined) s.addressHint = patch.addressHint;
      if (patch.agentState !== undefined) s.agentState = patch.agentState;
      if (patch.customerId !== undefined) s.customerId = patch.customerId;
      if (patch.addOrderId && !s.orderIds.includes(patch.addOrderId)) s.orderIds.push(patch.addOrderId);
    },
  };
}
