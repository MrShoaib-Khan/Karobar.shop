/**
 * Inbound pipeline: webhook events → stored messages → AI agent → replies.
 *
 * For each message event: de-duplicate on the provider id, find/create the conversation
 * (seller + channel + customer handle), link the customer by phone (WhatsApp), store the message,
 * update counters, then — only when the channel's agent is on and the conversation isn't handed
 * off — call the agent engine, send its replies and apply its handoff decision.
 * Status events update delivery ticks on our outbound messages.
 */
import { Types } from "mongoose";

import type { MessageStatus } from "@/constants/channels";
import { processInboundMessage, type ProcessInboundResult } from "@/lib/agent/engine";
import { isHttpError } from "@/lib/api/errors";
import type { InboundEvent, InboundMessageEvent, StatusEvent } from "@/lib/channels";
import { connectDB } from "@/lib/db";
import Channel, { type IChannel } from "@/models/Channel";
import Conversation, { type IConversation } from "@/models/Conversation";
import Customer, { type ICustomer } from "@/models/Customer";
import Message, { type IMessage } from "@/models/Message";
import { findCustomerByPhone } from "@/services/customers";

import { handOff } from "./alerts";
import { previewOf, sendOutbound } from "./outbound";
import { canSendFreeForm } from "./window";

const isDuplicateKey = (e: unknown) => typeof e === "object" && e !== null && (e as { code?: number }).code === 11000;

export interface ReceiveResult {
  outcome: "stored" | "duplicate";
  conversationId: string | null;
  messageId: string | null;
  agentCalled: boolean;
  replies: number;
}

export interface InboundRunResult {
  messages: number;
  duplicates: number;
  statuses: number;
  unrouted: number;
  errors: number;
}

/** The seller's channel for a webhook account id. A live channel wins over a disconnected one. */
export async function routeChannel(type: IChannel["type"], accountId: string): Promise<IChannel | null> {
  await connectDB();
  const found = await Channel.find({ type, externalAccountId: accountId }).select("+accessTokenEncrypted").sort({ updatedAt: -1 }).lean<IChannel[]>();
  return found.find((c) => c.status !== "disconnected") ?? found[0] ?? null;
}

/** Hands the chat to the seller and tells them once (services/channels/alerts). */
async function setHandoff(conversationId: Types.ObjectId, reason: string, now: Date, ev?: InboundMessageEvent) {
  await handOff(conversationId, reason, now, ev ? customerTextOf(ev) : null);
}

function customerTextOf(ev: InboundMessageEvent): string | null {
  const m = ev.message;
  if (m.type === "text") return m.text;
  return "caption" in m && m.caption ? m.caption : previewOf(ev.stored);
}

async function findOrCreateConversation(channel: IChannel, ev: InboundMessageEvent): Promise<IConversation> {
  const filter = { sellerId: channel.sellerId, channelType: channel.type, customerHandle: ev.from };
  const upsert = () =>
    Conversation.findOneAndUpdate(
      filter,
      {
        $setOnInsert: { status: "open", handoff: false, unreadCount: 0, orderIds: [] },
        $set: { channelId: channel._id },
      },
      { upsert: true, returnDocument: "after" }
    ).lean<IConversation>();
  try {
    return (await upsert())!;
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    return (await upsert())!; // lost an insert race: the document exists now
  }
}

async function runAgent(channel: IChannel, conversation: IConversation, ev: InboundMessageEvent, messageId: Types.ObjectId, now: Date) {
  let result: ProcessInboundResult;
  try {
    result = await processInboundMessage({
      sellerId: channel.sellerId,
      channelType: channel.type,
      conversationId: conversation._id,
      customerHandle: conversation.customerHandle,
      customerName: conversation.customerName ?? null,
      message: ev.message,
      messageId,
      now,
    });
  } catch (error) {
    console.error("[channels] agent failed:", error);
    await setHandoff(conversation._id, "agent_error", now, ev);
    return 0;
  }

  let sent = 0;
  for (const reply of result.replies ?? []) {
    // WhatsApp 24-hour rule: never send free-form text outside the window; leave it to the seller.
    if (reply.type === "text" && !canSendFreeForm(conversation, now)) {
      await setHandoff(conversation._id, "outside_24h_window", now, ev);
      continue;
    }
    try {
      await sendOutbound({ sellerId: channel.sellerId, conversation, content: reply, sender: "agent", agentMeta: result.meta ?? null, now });
      sent += 1;
    } catch (error) {
      if (!isHttpError(error)) throw error;
      await setHandoff(conversation._id, error.code === "WINDOW_CLOSED" ? "outside_24h_window" : error.code === "CHANNEL_DISCONNECTED" ? "channel_disconnected" : "agent_error", now, ev);
    }
  }
  if (result.handoff) await setHandoff(conversation._id, result.handoffReason || "agent_handoff", now, ev);
  return sent;
}

/** Stores one inbound customer message for a routed channel and lets the agent answer. */
export async function receiveMessage(channel: IChannel, ev: InboundMessageEvent, now = new Date()): Promise<ReceiveResult> {
  await connectDB();
  const duplicate: ReceiveResult = { outcome: "duplicate", conversationId: null, messageId: null, agentCalled: false, replies: 0 };
  if (await Message.exists({ sellerId: channel.sellerId, externalId: ev.externalId })) return duplicate;

  let conversation = await findOrCreateConversation(channel, ev);

  const set: Record<string, unknown> = {};
  if (ev.fromName && !conversation.customerName) set.customerName = ev.fromName;
  if (!conversation.customerId) {
    const customer =
      channel.type === "whatsapp"
        ? await findCustomerByPhone(channel.sellerId, ev.from)
        : await Customer.findOne({ sellerId: channel.sellerId, channelHandles: { $elemMatch: { channel: channel.type, handle: ev.from } } }).lean<ICustomer>();
    if (customer) {
      set.customerId = customer._id;
      if (!conversation.customerName && !ev.fromName) set.customerName = customer.name;
    }
  }

  let message: IMessage;
  try {
    const created = await Message.create({
      sellerId: channel.sellerId,
      conversationId: conversation._id,
      direction: "inbound",
      sender: "customer",
      type: ev.stored.type,
      text: ev.stored.text ?? null,
      media: ev.stored.media ?? null,
      location: ev.stored.location ?? null,
      externalId: ev.externalId,
      status: "received",
    });
    message = created.toObject() as IMessage;
  } catch (error) {
    if (isDuplicateKey(error)) return duplicate; // the same webhook delivered twice in parallel
    throw error;
  }

  // The window is measured from the customer's message time; never move it backwards.
  const inboundAt = ev.timestamp.getTime() > now.getTime() ? now : ev.timestamp;
  const lastInboundAt = conversation.lastInboundAt && conversation.lastInboundAt > inboundAt ? conversation.lastInboundAt : inboundAt;
  conversation =
    (await Conversation.findOneAndUpdate(
      { _id: conversation._id },
      { $set: { ...set, status: "open", lastInboundAt, lastMessageAt: now, lastMessagePreview: previewOf(message) }, $inc: { unreadCount: 1 } },
      { returnDocument: "after" }
    ).lean<IConversation>()) ?? conversation;
  await Channel.updateOne({ _id: channel._id }, { $set: { lastInboundAt: now } });

  const agentAllowed = channel.agentEnabled && channel.status === "connected" && !conversation.handoff;
  const replies = agentAllowed ? await runAgent(channel, conversation, ev, message._id, now) : 0;
  return { outcome: "stored", conversationId: conversation._id.toString(), messageId: message._id.toString(), agentCalled: agentAllowed, replies };
}

const STATUS_RANK: Record<string, number> = { queued: 0, sent: 1, delivered: 2, read: 3 };

/** Delivery/read/failed updates for our outbound messages. Ticks only move forward. */
export async function applyStatus(channel: IChannel, ev: StatusEvent): Promise<boolean> {
  const filter = { sellerId: channel.sellerId, externalId: ev.externalId, direction: "outbound" as const };
  if (ev.status === "failed") {
    const res = await Message.updateOne(filter, {
      $set: { status: "failed", nextRetryAt: null, error: { message: ev.error?.message ?? "The message could not be delivered", code: ev.error?.code ?? null } },
    });
    return res.matchedCount > 0;
  }
  const rank = STATUS_RANK[ev.status];
  const lower = (Object.keys(STATUS_RANK) as MessageStatus[]).filter((s) => STATUS_RANK[s] < rank);
  const stamp = ev.status === "sent" ? "sentAt" : ev.status === "delivered" ? "deliveredAt" : "readAt";
  const update: Record<string, unknown> = { status: ev.status, [stamp]: ev.timestamp };
  const updated = await Message.findOneAndUpdate({ ...filter, status: { $in: lower } }, { $set: update }, { returnDocument: "after" }).lean<IMessage>();
  if (updated && ev.status === "read") {
    // A read receipt covers every earlier message in the chat (Instagram only reports the latest).
    await Message.updateMany(
      { conversationId: updated.conversationId, direction: "outbound", status: { $in: ["sent", "delivered"] }, createdAt: { $lte: updated.createdAt } },
      { $set: { status: "read", readAt: ev.timestamp } }
    );
  }
  return Boolean(updated);
}

/** Processes parsed webhook events. Each event is independent: one failure doesn't stop the rest. */
export async function handleInboundEvents(events: InboundEvent[], options: { now?: Date } = {}): Promise<InboundRunResult> {
  const result: InboundRunResult = { messages: 0, duplicates: 0, statuses: 0, unrouted: 0, errors: 0 };
  const channels = new Map<string, IChannel | null>();
  for (const ev of events) {
    try {
      const key = `${ev.channelType}:${ev.accountId}`;
      if (!channels.has(key)) channels.set(key, await routeChannel(ev.channelType, ev.accountId));
      const channel = channels.get(key);
      if (!channel) {
        result.unrouted += 1;
        continue;
      }
      if (ev.kind === "message") {
        const r = await receiveMessage(channel, ev, options.now ?? new Date());
        if (r.outcome === "duplicate") result.duplicates += 1;
        else result.messages += 1;
      } else if (await applyStatus(channel, ev)) {
        result.statuses += 1;
      }
    } catch (error) {
      result.errors += 1;
      console.error("[channels] inbound event failed:", error);
    }
  }
  return result;
}
