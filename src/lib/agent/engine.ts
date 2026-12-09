/**
 * AI agent engine — the contract between the channels layer (Phase 2A) and the
 * agent (Phase 2B). See docs/PLAN.md, Phase 2.
 *
 * Who does what:
 * - Channels (2A) receive the webhook, de-duplicate, find/create the Conversation,
 *   store the inbound Message, and call `processInboundMessage` ONLY when the
 *   channel has `agentEnabled` and the conversation is not in `handoff`.
 *   Channels then send every returned reply through the channel adapter, store
 *   each as an outbound Message (sender "agent"), and, when `handoff` is true,
 *   mark the conversation as handed off with `handoffReason`.
 * - The agent (2B) decides the replies: seller-level AgentSettings (enabled,
 *   operating hours, spam limits, language, greeting), tools over products and
 *   orders, and handoff detection. It reads history from the Message collection
 *   and may update `Conversation.agentState` / `language` / `addressHint` /
 *   `customerId` / `orderIds`, but never writes Message documents itself.
 *
 * This file must not import from "next/*" so the engine can later move into a
 * separate service.
 */
import type { Types } from "mongoose";

import type { ChannelType } from "@/constants";

export type InboundMessage =
  | { type: "text"; text: string }
  | { type: "audio" | "image" | "video" | "document" | "sticker"; caption?: string | null; mimeType?: string | null }
  | { type: "location"; latitude: number; longitude: number; name?: string | null; address?: string | null }
  | { type: "unsupported" };

export interface ProcessInboundInput {
  sellerId: Types.ObjectId | string;
  channelType: ChannelType;
  conversationId: Types.ObjectId | string;
  /** Phone number (WhatsApp, E.164) or Instagram-scoped user id. */
  customerHandle: string;
  customerName?: string | null;
  message: InboundMessage;
  /** Inbound Message document id, already stored by the channels layer. */
  messageId?: Types.ObjectId | string;
  /** For tests. */
  now?: Date;
}

export type OutboundMessage =
  | { type: "text"; text: string }
  /** Only for WhatsApp outside the 24-hour window; the channels layer decides when this is needed. */
  | { type: "template"; name: string; language: string; params: string[] };

export interface ProcessInboundResult {
  replies: OutboundMessage[];
  /** True when the seller must take over this conversation. */
  handoff: boolean;
  handoffReason?: string | null;
  /** Free-form data to store on the outbound Message's `agentMeta` (tool calls, model, timings). */
  meta?: Record<string, unknown>;
}

/**
 * Placeholder until Phase 2B lands: hands every message to the seller.
 * Phase 2B replaces the body; the signature above is fixed.
 */
export async function processInboundMessage(input: ProcessInboundInput): Promise<ProcessInboundResult> {
  void input;
  return { replies: [], handoff: true, handoffReason: "agent_not_available" };
}
