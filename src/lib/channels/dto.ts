/**
 * JSON shapes returned by the channels and conversations APIs. Client-safe (no server imports).
 */
import type { ChannelStatus, ChannelType, MessageDirection, MessageSender, MessageStatus, MessageType } from "@/constants/channels";
import { HANDOFF_REASON_LABELS as AGENT_HANDOFF_LABELS } from "@/lib/agent/handoff";

export interface ChannelDTO {
  type: ChannelType;
  /** "mock" (demo mode) or "meta". */
  provider: string;
  status: ChannelStatus;
  isDemo: boolean;
  displayName: string | null;
  externalAccountId: string | null;
  businessAccountId: string | null;
  /** An access token is stored (the token itself is never returned). */
  hasToken: boolean;
  agentEnabled: boolean;
  lastError: { message: string; at: string; code: string | null } | null;
  connectedAt: string | null;
  disconnectedAt: string | null;
  lastInboundAt: string | null;
  lastOutboundAt: string | null;
}

export interface ChannelSetupDTO {
  /** The server has META_APP_SECRET + META_WEBHOOK_VERIFY_TOKEN (real connections possible). */
  metaConfigured: boolean;
  graphVersion: string;
  webhookUrls: Record<ChannelType, string>;
  /** Only when Meta is configured. */
  verifyToken: string | null;
  /** Dev-only customer-message simulator for demo channels. */
  simulatorEnabled: boolean;
}

export interface ChannelsOverviewDTO {
  channels: ChannelDTO[];
  setup: ChannelSetupDTO;
}

export interface MessageDTO {
  id: string;
  conversationId: string;
  direction: MessageDirection;
  sender: MessageSender;
  type: MessageType;
  text: string | null;
  media: { url: string | null; mimeType: string | null; caption: string | null } | null;
  location: { lat: number; lng: number; label: string | null; address: string | null } | null;
  template: { name: string; language: string; params: string[] } | null;
  status: MessageStatus;
  error: { message: string; code: string | null } | null;
  attempts: number;
  nextRetryAt: string | null;
  createdAt: string;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
}

export interface ConversationListItemDTO {
  id: string;
  channelType: ChannelType;
  customerHandle: string;
  customerName: string | null;
  customerId: string | null;
  status: "open" | "closed";
  /** The AI is paused: the seller (or the agent) handed this chat to a person. */
  handoff: boolean;
  handoffReason: string | null;
  /** Handed off and the customer is waiting for the seller (wrote after the seller's last reply). */
  needsReply: boolean;
  unreadCount: number;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  lastInboundAt: string | null;
}

export interface ConversationListDTO {
  items: ConversationListItemDTO[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: { all: number; attention: number; unread: number };
}

export interface ConversationDetailDTO {
  conversation: ConversationListItemDTO & { orderIds: string[]; handoffAt: string | null };
  channel: { status: ChannelStatus | "missing"; displayName: string | null; isDemo: boolean; agentEnabled: boolean };
  /** The seller's master AI switch (AI Agent page). */
  aiAgentOn: boolean;
  /** WhatsApp only: free-form replies are allowed until this time (null = window closed / not WhatsApp). */
  windowClosesAt: string | null;
  canReplyFreely: boolean;
  /** Why the seller can't send right now (channel disconnected…), or null. */
  sendBlockedReason: string | null;
  customer: { id: string; name: string; phone: string | null; isBlocked: boolean } | null;
  orders: { id: string; orderNumber: string; status: string; total: number; createdAt: string }[];
}

export interface MessagesPageDTO {
  items: MessageDTO[];
  /** Pass as `before` to load older messages; null when there are none. */
  nextBefore: string | null;
}

export interface InboxSummaryDTO {
  /** Conversations with unread customer messages. */
  unread: number;
  /** Open handed-off conversations where the customer is waiting for the seller's reply. */
  needsAttention: number;
  /** Open conversations where the AI is paused (handed to the seller), replied or not. */
  takenOver: number;
  /** Badge number: conversations that are unread or need attention. */
  badge: number;
}

/**
 * Plain-language reason for a handoff: the agent's reasons (`src/lib/agent/handoff.ts`) plus the ones
 * the channels layer and the inbox set.
 */
export const HANDOFF_REASON_LABELS: Record<string, string> = {
  ...AGENT_HANDOFF_LABELS,
  agent_handoff: "AI asked for help",
  agent_not_available: "AI agent isn't set up yet",
  agent_error: "AI could not reply",
  conversation_not_found: "AI could not reply",
  seller_took_over: "You took over",
  seller_replied: "You replied",
  channel_disconnected: "Channel was disconnected",
  outside_24h_window: "No customer message in 24 hours",
  customer_asked: "Customer asked for a person",
};

export function handoffReasonLabel(reason: string | null | undefined): string | null {
  if (!reason) return null;
  return HANDOFF_REASON_LABELS[reason] ?? reason.replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase());
}
