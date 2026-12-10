/**
 * Seller notifications from the channels pipeline (bell + optional email, services/notifications):
 *
 * - `handoff` — the AI (or the pipeline: outside the 24-hour window, a failed send, the spam limit)
 *   handed a chat to the seller. One per handoff: `handOff()` only notifies when it actually turned
 *   the handoff on, and the dedupe key includes the handoff time.
 * - `channel_error` — a send failed because the channel's token is invalid/expired, so the
 *   channel went from Connected to Error. One per channel per day at most.
 *
 * Notifications are best effort: a failure here never breaks message handling.
 */
import type { Types } from "mongoose";

import { CHANNEL_LABELS, type ChannelType } from "@/constants/channels";
import { HANDOFF_REASON_LABELS } from "@/lib/agent/handoff";
import { formatPhone } from "@/lib/phone";
import Channel, { type IChannel } from "@/models/Channel";
import Conversation, { type IConversation } from "@/models/Conversation";
import { notify } from "@/services/notifications";

/** Handoffs the seller started themselves need no notification. */
const SELLER_REASONS = new Set(["seller_replied", "seller_took_over", "channel_disconnected"]);

const PIPELINE_REASON_LABELS: Record<string, string> = {
  ...HANDOFF_REASON_LABELS,
  agent_handoff: "The AI handed this chat to you",
  agent_error: "The AI couldn't reply",
  outside_24h_window: "Customer's 24-hour WhatsApp window closed",
  send_failed: "A reply couldn't be sent",
};

function customerLabel(c: Pick<IConversation, "customerName" | "customerHandle" | "channelType">): string {
  if (c.customerName?.trim()) return c.customerName.trim();
  if (c.channelType === "whatsapp" && c.customerHandle.startsWith("+")) return formatPhone(c.customerHandle);
  return c.channelType === "instagram" ? `@${c.customerHandle}` : c.customerHandle;
}

async function safely(what: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (error) {
    if (process.env.NODE_ENV !== "test") console.error(`[channels] ${what} notification failed:`, error instanceof Error ? error.message : error);
  }
}

/**
 * Hands a conversation to the seller (no-op when it already is) and tells the seller once.
 * Returns true when this call turned the handoff on.
 */
export async function handOff(conversationId: Types.ObjectId, reason: string, now = new Date(), customerText?: string | null): Promise<boolean> {
  const conv = await Conversation.findOneAndUpdate(
    { _id: conversationId, handoff: false },
    { $set: { handoff: true, handoffReason: reason, handoffAt: now } },
    { returnDocument: "after" }
  ).lean<IConversation>();
  if (!conv) return false;
  if (!SELLER_REASONS.has(reason)) await notifyHandoff(conv, reason, now, customerText);
  return true;
}

export async function notifyHandoff(
  conv: Pick<IConversation, "_id" | "sellerId" | "customerName" | "customerHandle" | "channelType" | "lastMessagePreview">,
  reason: string,
  now = new Date(),
  customerText?: string | null
) {
  const who = customerLabel(conv);
  const channel = CHANNEL_LABELS[conv.channelType as ChannelType] ?? conv.channelType;
  const why = PIPELINE_REASON_LABELS[reason] ?? reason.replace(/[_-]+/g, " ");
  const preview = (customerText ?? conv.lastMessagePreview)?.trim();
  await safely("handoff", () =>
    notify(conv.sellerId, {
      type: "handoff",
      title: `${who} needs a reply on ${channel}`,
      body: preview ? `${why}. Last message: "${preview.slice(0, 140)}"` : `${why}.`,
      link: "/dashboard/inbox?filter=attention",
      priority: "normal",
      dedupeKey: `handoff:${conv._id.toString()}:${now.getTime()}`,
      data: { conversationId: conv._id.toString(), reason },
    })
  );
}

/**
 * Puts a channel in Error after a send failed because its token is no longer valid, and tells the
 * seller once (only on the Connected → Error change, at most once a day per channel).
 */
export async function markChannelError(channel: Pick<IChannel, "_id" | "sellerId" | "type">, error: { message: string; code?: string | null }, now = new Date()): Promise<boolean> {
  const res = await Channel.updateOne(
    { _id: channel._id, status: "connected" },
    { $set: { status: "error", lastError: { message: error.message.slice(0, 500), at: now, code: error.code ?? null } } }
  );
  if (res.modifiedCount !== 1) {
    // Already in error: keep the latest reason.
    await Channel.updateOne({ _id: channel._id, status: "error" }, { $set: { lastError: { message: error.message.slice(0, 500), at: now, code: error.code ?? null } } });
    return false;
  }
  const label = CHANNEL_LABELS[channel.type as ChannelType] ?? channel.type;
  await safely("channel error", () =>
    notify(channel.sellerId, {
      type: "channel_error",
      title: `${label} needs reconnecting`,
      body: `Messages to customers on ${label} are not going out: ${error.message.slice(0, 200)} Open Channels and connect it again.`,
      link: "/dashboard/channels",
      priority: "high",
      severity: "error",
      dedupeKey: `channel_error:${channel._id.toString()}:${now.toISOString().slice(0, 10)}`,
      data: { channelId: channel._id.toString(), channelType: channel.type, code: error.code ?? null },
    })
  );
  return true;
}
