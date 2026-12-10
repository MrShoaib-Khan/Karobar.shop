import { Schema, type HydratedDocument, type Types } from "mongoose";

import { CHANNEL_TYPES, type ChannelType } from "@/constants/channels";
import { RISK_LEVELS, type RiskLevel } from "@/constants/risk";

import { addressSchema, defineModel, type IAddress, type Timestamps } from "./shared";

export interface ICustomerChannelHandle {
  channel: ChannelType;
  /** WhatsApp wa_id or Instagram-scoped user id. */
  handle: string;
}

export interface ICustomerStats {
  ordersCount: number;
  deliveredCount: number;
  cancelledCount: number;
  returnedCount: number;
  refusedCount: number;
  /** Integer PKR of delivered orders. */
  totalSpent: number;
  lastOrderAt?: Date | null;
}

export interface ICustomer extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  name: string;
  /** E.164, encrypted at rest (`encrypt` from lib/crypto); look customers up by `phoneHash`. */
  phone?: string | null;
  /** `hashPhone(phone)` — unique per seller when present. */
  phoneHash?: string | null;
  email?: string | null;
  channelHandles: ICustomerChannelHandle[];
  addresses: IAddress[];
  notes?: string;
  tags: string[];
  /** 0 (safe) … 100 (high risk) — from cancellations, refusals, returns. */
  riskScore: number;
  riskFlags: string[];
  isBlocked: boolean;
  blockedReason?: string | null;
  blockedAt?: Date | null;
  stats: ICustomerStats;
  anonymizedAt?: Date | null;
  // --- Phase 3C risk fields (written by src/services/risk) ---
  riskLevel: RiskLevel;
  /** Why the score is what it is, e.g. { code: "refused", label: "Refused 2 parcels", points: 50 }. */
  riskReasons: { code: string; label: string; points: number }[];
  riskUpdatedAt?: Date | null;
  /** Orders the seller marked as fake / no-show. */
  fakeOrderIds: Types.ObjectId[];
}

export type CustomerDoc = HydratedDocument<ICustomer>;

/** Address lines that hold personal data; stored encrypted (`encrypt` from lib/crypto). */
export const ENCRYPTED_ADDRESS_FIELDS = ["line1", "line2", "landmark"] as const;

/**
 * Same shape as the shared address schema, but the encrypted lines may be longer than the
 * plaintext limit (ciphertext ≈ 4/3 × UTF-8 bytes + 45 chars). Plaintext limits are enforced by
 * `src/validators/customers.ts` before encryption.
 */
const storedAddressSchema = addressSchema.clone();
storedAddressSchema.path("line1", { type: String, required: true, trim: true, maxlength: 2000 });
storedAddressSchema.path("line2", { type: String, trim: true, maxlength: 2000 });
storedAddressSchema.path("landmark", { type: String, trim: true, maxlength: 2000 });

const customerSchema = new Schema<ICustomer>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, trim: true, default: null },
    phoneHash: { type: String, default: null },
    email: { type: String, trim: true, lowercase: true, default: null },
    channelHandles: {
      type: [
        new Schema<ICustomerChannelHandle>(
          { channel: { type: String, enum: CHANNEL_TYPES, required: true }, handle: { type: String, required: true, trim: true } },
          { _id: false }
        ),
      ],
      default: [],
    },
    addresses: { type: [storedAddressSchema], default: [] },
    notes: { type: String, trim: true, maxlength: 2000 },
    tags: { type: [{ type: String, trim: true, lowercase: true }], default: [] },
    riskScore: { type: Number, min: 0, max: 100, default: 0 },
    riskFlags: { type: [String], default: [] },
    isBlocked: { type: Boolean, default: false },
    blockedReason: { type: String, trim: true, default: null },
    blockedAt: { type: Date, default: null },
    stats: {
      ordersCount: { type: Number, default: 0 },
      deliveredCount: { type: Number, default: 0 },
      cancelledCount: { type: Number, default: 0 },
      returnedCount: { type: Number, default: 0 },
      refusedCount: { type: Number, default: 0 },
      totalSpent: { type: Number, default: 0 },
      lastOrderAt: { type: Date, default: null },
    },
    anonymizedAt: { type: Date, default: null },
    riskLevel: { type: String, enum: RISK_LEVELS, default: "low" },
    riskReasons: {
      type: [new Schema({ code: { type: String, required: true }, label: { type: String, required: true }, points: { type: Number, required: true } }, { _id: false })],
      default: [],
    },
    riskUpdatedAt: { type: Date, default: null },
    fakeOrderIds: { type: [{ type: Schema.Types.ObjectId, ref: "Order" }], default: [] },
  },
  { timestamps: true, versionKey: false }
);

customerSchema.index({ sellerId: 1, phoneHash: 1 }, { unique: true, partialFilterExpression: { phoneHash: { $type: "string" } } });
customerSchema.index({ sellerId: 1, "channelHandles.channel": 1, "channelHandles.handle": 1 });
customerSchema.index({ sellerId: 1, createdAt: -1 });
customerSchema.index({ sellerId: 1, "stats.lastOrderAt": -1 });
customerSchema.index({ sellerId: 1, isBlocked: 1 });
customerSchema.index({ sellerId: 1, name: 1 });

const Customer = defineModel<ICustomer>("Customer", customerSchema);
export { Customer };
export default Customer;
