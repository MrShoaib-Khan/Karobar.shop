/** Real numbers for the dashboard AI widget: messages the agent handled and orders it booked. */
import { Types } from "mongoose";

import { CHANNEL_LABELS, type ChannelType } from "@/constants/channels";
import { HANDOFF_REASON_LABELS } from "@/lib/agent/handoff";
import { getAiStatus } from "@/lib/ai/provider";
import { connectDB } from "@/lib/db";
import { Conversation } from "@/models/Conversation";
import { Message } from "@/models/Message";
import { Order } from "@/models/Order";

import { periodRange } from "./periods";
import { getAgentSettings } from "./settings";
import Channel from "@/models/Channel";

type Oid = Types.ObjectId | string;
const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);

async function agentOrders(sellerId: Types.ObjectId, from: Date) {
  const [row] = await Order.aggregate<{ n: number; value: number }>([
    { $match: { sellerId, "createdBy.type": "agent", createdAt: { $gte: from } } },
    { $group: { _id: null, n: { $sum: 1 }, value: { $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 0, "$total"] } } } },
  ]);
  return { count: row?.n ?? 0, value: row?.value ?? 0 };
}

export interface AgentActivity {
  id: string;
  kind: "reply" | "order" | "handoff";
  title: string;
  detail: string;
  at: string;
  link?: string;
}

export async function getAgentStats(sellerId: Oid, now = new Date()) {
  await connectDB();
  const seller = oid(sellerId);
  const today = periodRange("today", now).from;
  const week = periodRange("last_7_days", now).from;
  const agentMsg = { sellerId: seller, direction: "outbound", sender: "agent" } as const;

  const [liveChannels, settings, messagesToday, messagesWeek, ordersToday, ordersWeek, needsReply, recentMessages, recentOrders, recentHandoffs] = await Promise.all([
    Channel.find({ sellerId: seller, status: "connected", agentEnabled: true }, { type: 1 }).lean(),
    getAgentSettings(seller),
    Message.countDocuments({ ...agentMsg, createdAt: { $gte: today } }),
    Message.countDocuments({ ...agentMsg, createdAt: { $gte: week } }),
    agentOrders(seller, today),
    agentOrders(seller, week),
    Conversation.countDocuments({ sellerId: seller, handoff: true, status: "open" }),
    Message.find(agentMsg, { conversationId: 1, text: 1, createdAt: 1 }).sort({ createdAt: -1 }).limit(4).lean(),
    Order.find({ sellerId: seller, "createdBy.type": "agent" }, { orderNumber: 1, total: 1, channel: 1, createdAt: 1, customerSnapshot: 1 }).sort({ createdAt: -1 }).limit(4).lean(),
    Conversation.find({ sellerId: seller, handoff: true, handoffAt: { $ne: null } }, { handoffReason: 1, handoffAt: 1, channelType: 1, customerName: 1 }).sort({ handoffAt: -1 }).limit(3).lean(),
  ]);

  const convIds = [...new Set(recentMessages.map((m) => m.conversationId.toString()))].map((id) => new Types.ObjectId(id));
  const convs = convIds.length ? await Conversation.find({ _id: { $in: convIds }, sellerId: seller }, { channelType: 1, customerName: 1 }).lean() : [];
  const convById = new Map(convs.map((c) => [c._id.toString(), c]));

  const activity: AgentActivity[] = [
    ...recentMessages.map((m) => {
      const c = convById.get(m.conversationId.toString());
      const channel = c ? CHANNEL_LABELS[c.channelType as ChannelType] : "chat";
      return {
        id: `m:${m._id.toString()}`,
        kind: "reply" as const,
        title: `Replied on ${channel}${c?.customerName ? ` to ${c.customerName}` : ""}`,
        detail: (m.text ?? "").replace(/\s+/g, " ").slice(0, 90),
        at: new Date(m.createdAt).toISOString(),
        link: "/dashboard/inbox",
      };
    }),
    ...recentOrders.map((o) => ({
      id: `o:${o._id.toString()}`,
      kind: "order" as const,
      title: `Booked order ${o.orderNumber}`,
      detail: `${o.customerSnapshot?.name ?? "Customer"} · Rs ${o.total.toLocaleString("en-US")} · ${CHANNEL_LABELS[o.channel as ChannelType] ?? o.channel}`,
      at: new Date(o.createdAt).toISOString(),
      link: `/dashboard/orders/${o._id.toString()}`,
    })),
    ...recentHandoffs.map((c) => ({
      id: `h:${c._id.toString()}`,
      kind: "handoff" as const,
      title: `Handed a chat to you${c.customerName ? ` (${c.customerName})` : ""}`,
      detail: c.handoffReason ? HANDOFF_REASON_LABELS[c.handoffReason] ?? c.handoffReason.replace(/_/g, " ") : "Needs your reply",
      at: new Date(c.handoffAt as Date).toISOString(),
      link: "/dashboard/inbox",
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5);

  return {
    enabled: settings.enabled,
    /** Channels where the agent is actually answering (connected, agent on). */
    liveChannels: liveChannels.map((c) => c.type as ChannelType),
    agentName: settings.agentName,
    ai: getAiStatus(),
    today: { messagesHandled: messagesToday, ordersBooked: ordersToday.count, ordersValue: ordersToday.value },
    last7Days: { messagesHandled: messagesWeek, ordersBooked: ordersWeek.count, ordersValue: ordersWeek.value },
    needsReply,
    activity,
  };
}

export type AgentStats = Awaited<ReturnType<typeof getAgentStats>>;
