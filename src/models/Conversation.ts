import { Schema, type HydratedDocument, type Types } from "mongoose";

import { CHANNEL_TYPES, CONVERSATION_LANGUAGES, type ChannelType, type ConversationLanguage } from "@/constants/channels";

import { defineModel, locationPinSchema, type ILocationPin, type Timestamps } from "./shared";

export const CONVERSATION_STATUSES = ["open", "closed"] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];

export interface IConversation extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  channelId?: Types.ObjectId | null;
  channelType: ChannelType;
  /** wa_id / Instagram-scoped id. Unique per seller + channel. */
  customerHandle: string;
  customerId?: Types.ObjectId | null;
  customerName?: string | null;
  status: ConversationStatus;
  /** A human must answer; the agent stays silent while true. */
  handoff: boolean;
  handoffReason?: string | null;
  handoffAt?: Date | null;
  language?: ConversationLanguage | null;
  /** WhatsApp 24-hour window is measured from this. */
  lastInboundAt?: Date | null;
  lastOutboundAt?: Date | null;
  /** Last time the seller replied by hand; a handed-off chat needs a reply only when the customer wrote after it. */
  lastSellerReplyAt?: Date | null;
  lastMessageAt?: Date | null;
  lastMessagePreview?: string | null;
  unreadCount: number;
  /** Latest location pin, used as an address hint for orders. */
  addressHint?: ILocationPin | null;
  /** Free-form agent working memory (cart draft, collected fields…). */
  agentState?: Record<string, unknown> | null;
  /** Orders created in this conversation. */
  orderIds: Types.ObjectId[];
}

export type ConversationDoc = HydratedDocument<IConversation>;

const conversationSchema = new Schema<IConversation>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    channelId: { type: Schema.Types.ObjectId, ref: "Channel", default: null },
    channelType: { type: String, enum: CHANNEL_TYPES, required: true },
    customerHandle: { type: String, required: true, trim: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customer", default: null },
    customerName: { type: String, default: null },
    status: { type: String, enum: CONVERSATION_STATUSES, default: "open" },
    handoff: { type: Boolean, default: false },
    handoffReason: { type: String, default: null },
    handoffAt: { type: Date, default: null },
    language: { type: String, enum: CONVERSATION_LANGUAGES, default: null },
    lastInboundAt: { type: Date, default: null },
    lastOutboundAt: { type: Date, default: null },
    lastSellerReplyAt: { type: Date, default: null },
    lastMessageAt: { type: Date, default: null },
    lastMessagePreview: { type: String, default: null },
    unreadCount: { type: Number, default: 0 },
    addressHint: { type: locationPinSchema, default: null },
    agentState: { type: Schema.Types.Mixed, default: null },
    orderIds: { type: [{ type: Schema.Types.ObjectId, ref: "Order" }], default: [] },
  },
  { timestamps: true, versionKey: false, minimize: false }
);

conversationSchema.index({ sellerId: 1, channelType: 1, customerHandle: 1 }, { unique: true });
conversationSchema.index({ sellerId: 1, lastMessageAt: -1 });
conversationSchema.index({ sellerId: 1, handoff: 1, lastMessageAt: -1 });
conversationSchema.index({ sellerId: 1, customerId: 1 });
conversationSchema.index({ sellerId: 1, createdAt: -1 }); // chats started per period (analytics)

const Conversation = defineModel<IConversation>("Conversation", conversationSchema);
export { Conversation };
export default Conversation;
