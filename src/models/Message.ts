import { Schema, type HydratedDocument, type Types } from "mongoose";

import {
  MESSAGE_DIRECTIONS,
  MESSAGE_SENDERS,
  MESSAGE_STATUSES,
  MESSAGE_TYPES,
  type MessageDirection,
  type MessageSender,
  type MessageStatus,
  type MessageType,
} from "@/constants/channels";

import { defineModel, locationPinSchema, type ILocationPin, type Timestamps } from "./shared";

export interface IMessage extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  conversationId: Types.ObjectId;
  direction: MessageDirection;
  sender: MessageSender;
  /** Seller user id when sender = "seller". */
  senderUserId?: Types.ObjectId | null;
  type: MessageType;
  text?: string | null;
  media?: {
    fileId?: Types.ObjectId | null;
    url?: string | null;
    mimeType?: string | null;
    caption?: string | null;
    /** Provider media id (WhatsApp media id), for downloading later. */
    providerMediaId?: string | null;
  } | null;
  location?: ILocationPin | null;
  template?: { name: string; language: string; params: string[] } | null;
  /** Provider message id (wamid / mid) — dedupes webhook retries. */
  externalId?: string | null;
  status: MessageStatus;
  error?: { message: string; code?: string | null } | null;
  attempts: number;
  nextRetryAt?: Date | null;
  sentAt?: Date | null;
  deliveredAt?: Date | null;
  readAt?: Date | null;
  /** Agent metadata: tool calls made, model, tokens (for debugging & price checks). */
  agentMeta?: Record<string, unknown> | null;
}

export type MessageDoc = HydratedDocument<IMessage>;

const messageSchema = new Schema<IMessage>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
    direction: { type: String, enum: MESSAGE_DIRECTIONS, required: true },
    sender: { type: String, enum: MESSAGE_SENDERS, required: true },
    senderUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    type: { type: String, enum: MESSAGE_TYPES, default: "text" },
    text: { type: String, default: null, maxlength: 8000 },
    media: {
      type: new Schema({ fileId: { type: Schema.Types.ObjectId, default: null }, url: String, mimeType: String, caption: String, providerMediaId: String }, { _id: false }),
      default: null,
    },
    location: { type: locationPinSchema, default: null },
    template: {
      type: new Schema({ name: { type: String, required: true }, language: { type: String, default: "en" }, params: { type: [String], default: [] } }, { _id: false }),
      default: null,
    },
    externalId: { type: String, default: null },
    status: { type: String, enum: MESSAGE_STATUSES, default: "queued" },
    error: { type: new Schema({ message: { type: String, required: true }, code: { type: String, default: null } }, { _id: false }), default: null },
    attempts: { type: Number, default: 0 },
    nextRetryAt: { type: Date, default: null },
    sentAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    readAt: { type: Date, default: null },
    agentMeta: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true, versionKey: false }
);

messageSchema.index({ conversationId: 1, createdAt: 1 });
messageSchema.index({ sellerId: 1, createdAt: -1 });
messageSchema.index({ sellerId: 1, externalId: 1 }, { unique: true, partialFilterExpression: { externalId: { $type: "string" } } });
messageSchema.index({ status: 1, nextRetryAt: 1 }, { partialFilterExpression: { status: "failed" } });

const Message = defineModel<IMessage>("Message", messageSchema);
export { Message };
export default Message;
