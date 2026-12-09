/**
 * Outbound messages: send through the channel adapter, store the result, retry failures with
 * exponential backoff (max 5 attempts), refuse sends on disconnected channels and respect the
 * WhatsApp 24-hour window and the Instagram hourly call limit.
 */
import { Types } from "mongoose";

import { CHANNEL_LABELS, INSTAGRAM_CALLS_PER_HOUR, type ChannelType, type MessageSender } from "@/constants/channels";
import type { OutboundMessage } from "@/lib/agent/engine";
import { HttpError, badRequest, conflict } from "@/lib/api/errors";
import { ChannelSendError, getAdapter, type ChannelCredentials, type ChannelProvider } from "@/lib/channels";
import { decryptMaybe } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import Channel, { type IChannel } from "@/models/Channel";
import Conversation, { type IConversation } from "@/models/Conversation";
import Message, { type IMessage } from "@/models/Message";

import { canSendFreeForm } from "./window";

export const MAX_SEND_ATTEMPTS = 5;
export const RETRY_BASE_SECONDS = 30;
const HOUR = 60 * 60;

type Oid = Types.ObjectId | string;
const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);

/** Delay before the next try after `attempts` failed tries: 30s, 1m, 2m, 4m… */
export function retryDelayMs(attempts: number): number {
  return RETRY_BASE_SECONDS * 1000 * 2 ** Math.max(0, attempts - 1);
}

/** Short text for the conversation list. */
export function previewOf(m: { type: string; text?: string | null; template?: { name: string } | null }): string {
  if (m.type === "template") return `Template: ${m.template?.name ?? ""}`.trim();
  const labels: Record<string, string> = {
    image: "Photo",
    audio: "Voice message",
    video: "Video",
    document: "Document",
    sticker: "Sticker",
    location: "Location",
    unsupported: "Message type not supported",
  };
  const text = m.text?.trim();
  if (m.type === "text" || m.type === "interactive") return (text ?? "").slice(0, 160);
  const label = labels[m.type] ?? "Message";
  return text ? `${label}: ${text}`.slice(0, 160) : label;
}

export async function loadChannel(sellerId: Oid, type: ChannelType) {
  await connectDB();
  return Channel.findOne({ sellerId: oid(sellerId), type }).select("+accessTokenEncrypted").lean<IChannel>();
}

export function credentialsOf(channel: IChannel): ChannelCredentials {
  return {
    type: channel.type,
    provider: (channel.provider === "meta" ? "meta" : "mock") as ChannelProvider,
    externalAccountId: channel.externalAccountId ?? null,
    accessToken: channel.accessTokenEncrypted ? decryptMaybe(channel.accessTokenEncrypted) : null,
  };
}

/** Plain-language reason why nothing can be sent on this channel, or null. */
export function sendBlockedReason(channel: Pick<IChannel, "status"> | null, type: ChannelType): string | null {
  const label = CHANNEL_LABELS[type];
  if (!channel) return `${label} isn't connected. Connect it in Social channels to send messages.`;
  if (channel.status === "disconnected") return `${label} is disconnected. Reconnect it in Social channels to send messages.`;
  return null;
}

function contentOf(message: Pick<IMessage, "type" | "text" | "template">): OutboundMessage {
  if (message.type === "template" && message.template) {
    return { type: "template", name: message.template.name, language: message.template.language, params: message.template.params ?? [] };
  }
  return { type: "text", text: message.text ?? "" };
}

export function windowClosedError() {
  return new HttpError(422, "It's been more than 24 hours since the customer's last message. WhatsApp only allows approved template messages now.", {
    code: "WINDOW_CLOSED",
  });
}

/** Tries to deliver a stored outbound message once, and records the outcome. */
export async function attemptSend(message: IMessage, channel: IChannel, conversation: Pick<IConversation, "_id" | "customerHandle" | "channelType">, now = new Date()): Promise<IMessage> {
  const content = contentOf(message);
  const adapter = getAdapter(channel.type, channel.provider);
  const attempts = (message.attempts ?? 0) + 1;

  try {
    if (channel.type === "instagram") {
      // Instagram allows 200 API calls per hour per account (PLAN §3, Phase 2A).
      const limit = await rateLimit(`ig-send:${channel._id.toString()}`, INSTAGRAM_CALLS_PER_HOUR, HOUR);
      if (!limit.allowed) {
        throw new ChannelSendError("Instagram's hourly message limit was reached. It will be sent automatically when the limit resets.", {
          code: "RATE_LIMITED",
          retryable: true,
          retryAfterSeconds: Math.ceil((limit.resetAt.getTime() - now.getTime()) / 1000),
        });
      }
    }
    const creds = credentialsOf(channel);
    const result =
      content.type === "template"
        ? await adapter.sendTemplate(creds, conversation.customerHandle, content)
        : await adapter.sendText(creds, conversation.customerHandle, content.text);

    const updated = await Message.findOneAndUpdate(
      { _id: message._id },
      { $set: { status: "sent", externalId: result.externalId, sentAt: now, attempts, error: null, nextRetryAt: null } },
      { returnDocument: "after" }
    ).lean<IMessage>();
    await Promise.all([
      Conversation.updateOne({ _id: conversation._id }, { $set: { lastOutboundAt: now } }),
      Channel.updateOne(
        { _id: channel._id },
        channel.status === "error" ? { $set: { lastOutboundAt: now, status: "connected", lastError: null } } : { $set: { lastOutboundAt: now } }
      ),
    ]);
    return updated ?? message;
  } catch (error) {
    const err = error instanceof ChannelSendError ? error : new ChannelSendError(error instanceof Error ? error.message : "Sending failed", { retryable: true, code: "UNKNOWN" });
    const retry = err.retryable && attempts < MAX_SEND_ATTEMPTS;
    const delay = Math.max(retryDelayMs(attempts), (err.retryAfterSeconds ?? 0) * 1000);
    const updated = await Message.findOneAndUpdate(
      { _id: message._id },
      {
        $set: {
          status: "failed",
          attempts,
          error: { message: err.message.slice(0, 500), code: err.code },
          nextRetryAt: retry ? new Date(now.getTime() + delay) : null,
        },
      },
      { returnDocument: "after" }
    ).lean<IMessage>();
    if (err.authError) {
      await Channel.updateOne({ _id: channel._id, status: { $ne: "disconnected" } }, { $set: { status: "error", lastError: { message: err.message.slice(0, 500), at: now, code: err.code } } });
    }
    return updated ?? message;
  }
}

export interface SendOutboundInput {
  sellerId: Oid;
  conversation: Pick<IConversation, "_id" | "channelType" | "customerHandle" | "lastInboundAt">;
  content: OutboundMessage;
  sender: Extract<MessageSender, "agent" | "seller" | "system">;
  senderUserId?: Oid | null;
  agentMeta?: Record<string, unknown> | null;
  now?: Date;
}

/**
 * Stores an outbound message and tries to send it. Throws (409/422/400) only when the message
 * can't be sent at all (channel disconnected, WhatsApp window closed, template on Instagram);
 * provider failures are stored on the message (status "failed", retried later).
 */
export async function sendOutbound(input: SendOutboundInput): Promise<IMessage> {
  const now = input.now ?? new Date();
  const { conversation, content } = input;
  const channel = await loadChannel(input.sellerId, conversation.channelType);
  const blocked = sendBlockedReason(channel, conversation.channelType);
  if (blocked || !channel) throw conflict(blocked ?? "Channel not connected", "CHANNEL_DISCONNECTED");

  if (content.type === "text") {
    if (!content.text.trim()) throw badRequest("Type a message first", { text: ["Type a message first"] }, "VALIDATION_ERROR");
    if (!canSendFreeForm(conversation, now)) throw windowClosedError();
  } else if (conversation.channelType !== "whatsapp") {
    throw badRequest("Templates are only used on WhatsApp", undefined, "TEMPLATE_UNSUPPORTED");
  }

  const created = await Message.create({
    sellerId: oid(input.sellerId),
    conversationId: conversation._id,
    direction: "outbound",
    sender: input.sender,
    senderUserId: input.senderUserId ? oid(input.senderUserId) : null,
    type: content.type === "template" ? "template" : "text",
    text: content.type === "text" ? content.text : null,
    template: content.type === "template" ? { name: content.name, language: content.language, params: content.params } : null,
    status: "queued",
    attempts: 0,
    agentMeta: input.agentMeta ?? null,
  });
  const message = created.toObject() as IMessage;

  await Conversation.updateOne({ _id: conversation._id }, { $set: { lastMessageAt: now, lastMessagePreview: previewOf(message) } });
  return attemptSend(message, channel, conversation, now);
}

async function finalFailure(messageId: Types.ObjectId, message: string, code: string) {
  return Message.findOneAndUpdate({ _id: messageId }, { $set: { status: "failed", nextRetryAt: null, error: { message, code } } }, { returnDocument: "after" }).lean<IMessage>();
}

/** Re-checks a failed message and sends it again (cron or the seller's "Retry" button). */
async function resend(message: IMessage, now: Date, options: { throwOnBlocked: boolean }): Promise<IMessage | null> {
  const conversation = await Conversation.findOne({ _id: message.conversationId, sellerId: message.sellerId }).lean<IConversation>();
  if (!conversation) return finalFailure(message._id, "The conversation no longer exists", "NO_CONVERSATION");
  const channel = await loadChannel(message.sellerId, conversation.channelType);
  const blocked = sendBlockedReason(channel, conversation.channelType);
  if (blocked || !channel) {
    if (options.throwOnBlocked) throw conflict(blocked ?? "Channel not connected", "CHANNEL_DISCONNECTED");
    return finalFailure(message._id, blocked ?? "Channel not connected", "CHANNEL_DISCONNECTED");
  }
  if (message.type !== "template" && !canSendFreeForm(conversation, now)) {
    if (options.throwOnBlocked) throw windowClosedError();
    await Conversation.updateOne(
      { _id: conversation._id, handoff: false },
      { $set: { handoff: true, handoffReason: "outside_24h_window", handoffAt: now } }
    );
    return finalFailure(message._id, windowClosedError().message, "WINDOW_CLOSED");
  }
  return attemptSend(message, channel, conversation, now);
}

/** Seller pressed "Retry" on a failed message. */
export async function retryMessageNow(sellerId: Oid, conversationId: Oid, messageId: Oid, now = new Date()): Promise<IMessage> {
  await connectDB();
  const claimed = await Message.findOneAndUpdate(
    { _id: oid(messageId), sellerId: oid(sellerId), conversationId: oid(conversationId), direction: "outbound", status: "failed" },
    { $set: { status: "queued", nextRetryAt: null } },
    { returnDocument: "after" }
  ).lean<IMessage>();
  if (!claimed) throw new HttpError(404, "This message can't be retried (it may have been sent already)", { code: "NOT_FOUND" });
  try {
    return (await resend(claimed, now, { throwOnBlocked: true })) ?? claimed;
  } catch (error) {
    // Put it back as failed so it still shows the retry button.
    await Message.updateOne({ _id: claimed._id, status: "queued" }, { $set: { status: "failed" } });
    throw error;
  }
}

export interface RetryRunResult {
  processed: number;
  sent: number;
  failed: number;
}

/** Cron: retries failed outbound messages whose `nextRetryAt` has passed. */
export async function retryDueMessages(now = new Date(), batchSize = 50): Promise<RetryRunResult> {
  await connectDB();
  const due = await Message.find({ status: "failed", direction: "outbound", nextRetryAt: { $ne: null, $lte: now }, attempts: { $lt: MAX_SEND_ATTEMPTS } })
    .sort({ nextRetryAt: 1 })
    .limit(batchSize)
    .select("_id")
    .lean();

  const result: RetryRunResult = { processed: 0, sent: 0, failed: 0 };
  for (const { _id } of due) {
    // Claim atomically so two cron runs never send the same message twice.
    const claimed = await Message.findOneAndUpdate(
      { _id, status: "failed", nextRetryAt: { $ne: null, $lte: now } },
      { $set: { status: "queued", nextRetryAt: null } },
      { returnDocument: "after" }
    ).lean<IMessage>();
    if (!claimed) continue;
    result.processed += 1;
    const out = await resend(claimed, now, { throwOnBlocked: false });
    if (out?.status === "sent") result.sent += 1;
    else result.failed += 1;
  }
  return result;
}
