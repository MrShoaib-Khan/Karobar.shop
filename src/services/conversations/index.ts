/** Inbox: conversation list, thread, seller replies, take over / hand back, read state. */
import { Types } from "mongoose";

import { HttpError, escapeRegex, paginated, toObjectId } from "@/lib/api";
import type { ConversationDetailDTO, ConversationListDTO, InboxSummaryDTO, MessageDTO, MessagesPageDTO } from "@/lib/channels/dto";
import { decryptMaybe } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { AgentSettings } from "@/models/AgentSettings";
import Channel, { type IChannel } from "@/models/Channel";
import Conversation, { type IConversation } from "@/models/Conversation";
import Customer, { type ICustomer } from "@/models/Customer";
import Message, { type IMessage } from "@/models/Message";
import Order from "@/models/Order";
import { retryMessageNow, sendBlockedReason, sendOutbound } from "@/services/channels/outbound";
import { canSendFreeForm, windowClosesAt } from "@/services/channels/window";
import type { ConversationListQuery, ConversationPatch, ReplyInput } from "@/validators/conversations";

import { toConversationDTO, toMessageDTO } from "./serialize";

export { toConversationDTO, toMessageDTO } from "./serialize";

type Oid = Types.ObjectId | string;
const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);

/** The AI is paused for these: open and handed to the seller. */
const TAKEN_OVER = { handoff: true, status: "open" } as const;
/** "Needs reply" = taken over and the customer wrote after the seller's last reply (see `needsSellerReply`). */
const ATTENTION = {
  ...TAKEN_OVER,
  lastInboundAt: { $ne: null },
  $expr: { $gt: ["$lastInboundAt", { $ifNull: ["$lastSellerReplyAt", new Date(0)] }] },
} as const;

export async function listConversations(sellerId: Oid, query: Partial<ConversationListQuery> = {}): Promise<ConversationListDTO> {
  await connectDB();
  const seller = oid(sellerId);
  const page = query.page ?? 1;
  const limit = query.limit ?? 30;

  const base: Record<string, unknown> = { sellerId: seller };
  if (query.channel) base.channelType = query.channel;
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), "i");
    const digits = query.search.replace(/\D/g, "");
    const or: Record<string, unknown>[] = [{ customerName: rx }, { customerHandle: rx }, { lastMessagePreview: rx }];
    // "0300 1234567" should find "+923001234567".
    if (digits.length >= 4) or.push({ customerHandle: new RegExp(escapeRegex(digits.replace(/^0/, ""))) });
    base.$or = or;
  }
  const filter = { ...base, ...(query.filter === "attention" ? ATTENTION : query.filter === "unread" ? { unreadCount: { $gt: 0 } } : {}) };

  const [docs, total, all, attention, unread] = await Promise.all([
    Conversation.find(filter)
      .sort({ lastMessageAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean<IConversation[]>(),
    Conversation.countDocuments(filter),
    Conversation.countDocuments(base),
    Conversation.countDocuments({ ...base, ...ATTENTION }),
    Conversation.countDocuments({ ...base, unreadCount: { $gt: 0 } }),
  ]);
  return { ...paginated(docs.map(toConversationDTO), total, { page, limit }), counts: { all, attention, unread } };
}

export async function requireConversation(sellerId: Oid, id: string): Promise<IConversation> {
  await connectDB();
  const conv = await Conversation.findOne({ _id: toObjectId(id, "Conversation"), sellerId: oid(sellerId) }).lean<IConversation>();
  if (!conv) throw new HttpError(404, "Conversation not found", { code: "NOT_FOUND" });
  return conv;
}

export async function getConversationDetail(sellerId: Oid, id: string, now = new Date()): Promise<ConversationDetailDTO> {
  const conv = await requireConversation(sellerId, id);
  const seller = oid(sellerId);
  const [channel, customer, orders, settings] = await Promise.all([
    Channel.findOne({ sellerId: seller, type: conv.channelType }).lean<IChannel>(),
    conv.customerId ? Customer.findOne({ _id: conv.customerId, sellerId: seller }).select("name phone isBlocked").lean<ICustomer>() : null,
    Order.find({ sellerId: seller, $or: [{ _id: { $in: conv.orderIds ?? [] } }, { conversationId: conv._id }] })
      .sort({ createdAt: -1 })
      .limit(10)
      .select("orderNumber status total createdAt")
      .lean<{ _id: Types.ObjectId; orderNumber: string; status: string; total: number; createdAt: Date }[]>(),
    AgentSettings.findOne({ sellerId: seller }).select("enabled").lean<{ enabled?: boolean }>(),
  ]);
  const closes = windowClosesAt(conv);
  const open = canSendFreeForm(conv, now);
  return {
    conversation: { ...toConversationDTO(conv), orderIds: (conv.orderIds ?? []).map(String), handoffAt: conv.handoffAt ? conv.handoffAt.toISOString() : null },
    channel: channel
      ? { status: channel.status, displayName: channel.displayName ?? null, isDemo: channel.provider !== "meta", agentEnabled: channel.agentEnabled }
      : { status: "missing", displayName: null, isDemo: false, agentEnabled: false },
    aiAgentOn: settings?.enabled ?? true,
    windowClosesAt: closes && open ? closes.toISOString() : null,
    canReplyFreely: open,
    sendBlockedReason: sendBlockedReason(channel, conv.channelType),
    customer: customer ? { id: customer._id.toString(), name: customer.name, phone: decryptMaybe(customer.phone ?? null), isBlocked: customer.isBlocked } : null,
    orders: orders.map((o) => ({ id: o._id.toString(), orderNumber: o.orderNumber, status: o.status, total: o.total, createdAt: o.createdAt.toISOString() })),
  };
}

/** Latest messages (oldest first). `before` = a message id to page further back. */
export async function listMessages(sellerId: Oid, conversationId: string, options: { before?: string; limit?: number } = {}): Promise<MessagesPageDTO> {
  const conv = await requireConversation(sellerId, conversationId);
  const limit = options.limit ?? 100;
  const filter: Record<string, unknown> = { conversationId: conv._id, sellerId: oid(sellerId) };
  if (options.before) {
    const pivot = await Message.findOne({ _id: toObjectId(options.before, "Message"), conversationId: conv._id }).select("createdAt").lean<IMessage>();
    if (pivot) filter.$or = [{ createdAt: { $lt: pivot.createdAt } }, { createdAt: pivot.createdAt, _id: { $lt: pivot._id } }];
  }
  const docs = await Message.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean<IMessage[]>();
  const hasMore = docs.length > limit;
  const page = docs.slice(0, limit).reverse();
  return { items: page.map(toMessageDTO), nextBefore: hasMore && page.length ? page[0]._id.toString() : null };
}

/**
 * The seller replies by hand. Replying takes the chat over from the AI (handoff on), so the
 * customer never gets answers from both. Outside WhatsApp's 24-hour window only templates go out.
 */
export async function sendSellerReply(sellerId: Oid, userId: Oid, conversationId: string, input: ReplyInput, now = new Date()): Promise<MessageDTO> {
  const conv = await requireConversation(sellerId, conversationId);
  const content = input.template
    ? ({ type: "template", name: input.template.name, language: input.template.language, params: input.template.params } as const)
    : ({ type: "text", text: input.text ?? "" } as const);
  const message = await sendOutbound({ sellerId, conversation: conv, content, sender: "seller", senderUserId: userId, now });
  await Conversation.updateOne(
    { _id: conv._id },
    {
      $set: { unreadCount: 0, status: "open", lastSellerReplyAt: now, ...(conv.handoff ? {} : { handoff: true, handoffReason: "seller_replied", handoffAt: now }) },
    }
  );
  return toMessageDTO(message);
}

export async function retryMessage(sellerId: Oid, conversationId: string, messageId: string, now = new Date()): Promise<MessageDTO> {
  const conv = await requireConversation(sellerId, conversationId);
  return toMessageDTO(await retryMessageNow(sellerId, conv._id, toObjectId(messageId, "Message"), now));
}

/** Take over (handoff on) / hand back to the AI (handoff off) / close or reopen. */
export async function updateConversation(sellerId: Oid, conversationId: string, patch: ConversationPatch, now = new Date()) {
  const conv = await requireConversation(sellerId, conversationId);
  const set: Record<string, unknown> = {};
  if (patch.handoff === true && !conv.handoff) Object.assign(set, { handoff: true, handoffReason: "seller_took_over", handoffAt: now });
  if (patch.handoff === false) Object.assign(set, { handoff: false, handoffReason: null, handoffAt: null });
  if (patch.status) set.status = patch.status;
  if (Object.keys(set).length) await Conversation.updateOne({ _id: conv._id }, { $set: set });
  return getConversationDetail(sellerId, conversationId, now);
}

export async function markConversationRead(sellerId: Oid, conversationId: string) {
  const conv = await requireConversation(sellerId, conversationId);
  await Conversation.updateOne({ _id: conv._id }, { $set: { unreadCount: 0 } });
  return { id: conv._id.toString(), unreadCount: 0 };
}

/** Sidebar badge numbers. */
export async function getInboxSummary(sellerId: Oid): Promise<InboxSummaryDTO> {
  await connectDB();
  const seller = oid(sellerId);
  const [unread, needsAttention, badge, takenOver] = await Promise.all([
    Conversation.countDocuments({ sellerId: seller, unreadCount: { $gt: 0 } }),
    Conversation.countDocuments({ sellerId: seller, ...ATTENTION }),
    Conversation.countDocuments({ sellerId: seller, $or: [{ unreadCount: { $gt: 0 } }, ATTENTION] }),
    Conversation.countDocuments({ sellerId: seller, ...TAKEN_OVER }),
  ]);
  return { unread, needsAttention, badge, takenOver };
}
