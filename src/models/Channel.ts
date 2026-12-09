import { Schema, type HydratedDocument, type Types } from "mongoose";

import { CHANNEL_STATUSES, CHANNEL_TYPES, type ChannelStatus, type ChannelType } from "@/constants/channels";

import { defineModel, type Timestamps } from "./shared";

export interface IChannel extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  type: ChannelType;
  /** "mock" or "meta". */
  provider: string;
  status: ChannelStatus;
  /** WhatsApp phone_number_id / Instagram account id — used to route webhooks. */
  externalAccountId?: string | null;
  /** WhatsApp Business Account id. */
  businessAccountId?: string | null;
  /** Shown in the UI: phone number or @handle. */
  displayName?: string | null;
  /** Encrypted with lib/crypto `encrypt()`; never returned to clients. */
  accessTokenEncrypted?: string | null;
  tokenExpiresAt?: Date | null;
  /** AI agent replies on this channel. */
  agentEnabled: boolean;
  lastError?: { message: string; at: Date; code?: string | null } | null;
  connectedAt?: Date | null;
  disconnectedAt?: Date | null;
  lastInboundAt?: Date | null;
  lastOutboundAt?: Date | null;
}

export type ChannelDoc = HydratedDocument<IChannel>;

const channelSchema = new Schema<IChannel>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: CHANNEL_TYPES, required: true },
    provider: { type: String, default: "mock" },
    status: { type: String, enum: CHANNEL_STATUSES, default: "disconnected" },
    externalAccountId: { type: String, default: null },
    businessAccountId: { type: String, default: null },
    displayName: { type: String, default: null },
    accessTokenEncrypted: { type: String, default: null, select: false },
    tokenExpiresAt: { type: Date, default: null },
    agentEnabled: { type: Boolean, default: true },
    lastError: {
      type: new Schema({ message: { type: String, required: true }, at: { type: Date, required: true }, code: { type: String, default: null } }, { _id: false }),
      default: null,
    },
    connectedAt: { type: Date, default: null },
    disconnectedAt: { type: Date, default: null },
    lastInboundAt: { type: Date, default: null },
    lastOutboundAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

channelSchema.index({ sellerId: 1, type: 1 }, { unique: true });
channelSchema.index({ type: 1, externalAccountId: 1 }, { partialFilterExpression: { externalAccountId: { $type: "string" } } });

const Channel = defineModel<IChannel>("Channel", channelSchema);
export { Channel };
export default Channel;
