import type { ConversationListItemDTO, MessageDTO } from "@/lib/channels/dto";
import type { IConversation } from "@/models/Conversation";
import type { IMessage } from "@/models/Message";

const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);

/** Handed to the seller, open, and the customer wrote after the seller's last reply. */
export function needsSellerReply(c: Pick<IConversation, "handoff" | "status" | "lastInboundAt" | "lastSellerReplyAt">): boolean {
  if (!c.handoff || c.status !== "open" || !c.lastInboundAt) return false;
  return !c.lastSellerReplyAt || new Date(c.lastInboundAt) > new Date(c.lastSellerReplyAt);
}

export function toConversationDTO(c: IConversation): ConversationListItemDTO {
  return {
    id: c._id.toString(),
    channelType: c.channelType,
    customerHandle: c.customerHandle,
    customerName: c.customerName ?? null,
    customerId: c.customerId ? c.customerId.toString() : null,
    status: c.status,
    handoff: c.handoff,
    handoffReason: c.handoffReason ?? null,
    needsReply: needsSellerReply(c),
    unreadCount: c.unreadCount ?? 0,
    lastMessageAt: iso(c.lastMessageAt),
    lastMessagePreview: c.lastMessagePreview ?? null,
    lastInboundAt: iso(c.lastInboundAt),
  };
}

export function toMessageDTO(m: IMessage): MessageDTO {
  return {
    id: m._id.toString(),
    conversationId: m.conversationId.toString(),
    direction: m.direction,
    sender: m.sender,
    type: m.type,
    text: m.text ?? null,
    media: m.media ? { url: m.media.url ?? null, mimeType: m.media.mimeType ?? null, caption: m.media.caption ?? null } : null,
    location: m.location ? { lat: m.location.lat, lng: m.location.lng, label: m.location.label ?? null, address: m.location.address ?? null } : null,
    template: m.template ? { name: m.template.name, language: m.template.language, params: m.template.params ?? [] } : null,
    status: m.status,
    error: m.error ? { message: m.error.message, code: m.error.code ?? null } : null,
    attempts: m.attempts ?? 0,
    nextRetryAt: iso(m.nextRetryAt),
    createdAt: new Date(m.createdAt).toISOString(),
    sentAt: iso(m.sentAt),
    deliveredAt: iso(m.deliveredAt),
    readAt: iso(m.readAt),
  };
}
