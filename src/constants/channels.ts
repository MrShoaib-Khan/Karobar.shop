/** Messaging channels a seller can connect. */
export const CHANNEL_TYPES = ["whatsapp", "instagram"] as const;
export type ChannelType = (typeof CHANNEL_TYPES)[number];

export const CHANNEL_LABELS: Record<ChannelType, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
};

export const CHANNEL_STATUSES = ["connected", "disconnected", "error"] as const;
export type ChannelStatus = (typeof CHANNEL_STATUSES)[number];

/** Where an order came from. */
export const ORDER_CHANNELS = ["whatsapp", "instagram", "manual", "web"] as const;
export type OrderChannel = (typeof ORDER_CHANNELS)[number];

export const ORDER_CHANNEL_LABELS: Record<OrderChannel, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  manual: "Manual",
  web: "Web",
};

/** WhatsApp customer-service window: free-form replies only within 24h of the last inbound message. */
export const WHATSAPP_WINDOW_HOURS = 24;
/** Instagram Graph API send limit per account. */
export const INSTAGRAM_CALLS_PER_HOUR = 200;
/** Bot spam limits per customer (PLAN §4). */
export const CUSTOMER_MESSAGES_PER_MINUTE = 20;
export const CUSTOMER_MESSAGES_PER_DAY = 200;

export const MESSAGE_DIRECTIONS = ["inbound", "outbound"] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];

export const MESSAGE_SENDERS = ["customer", "agent", "seller", "system"] as const;
export type MessageSender = (typeof MESSAGE_SENDERS)[number];

export const MESSAGE_TYPES = [
  "text",
  "image",
  "audio",
  "video",
  "document",
  "sticker",
  "location",
  "template",
  "interactive",
  "unsupported",
] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

export const MESSAGE_STATUSES = ["received", "queued", "sent", "delivered", "read", "failed"] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export const CONVERSATION_LANGUAGES = ["en", "ur", "roman_ur"] as const;
export type ConversationLanguage = (typeof CONVERSATION_LANGUAGES)[number];
