import { Schema, type HydratedDocument, type Types } from "mongoose";

import { OTP_PURPOSES, type OtpPurpose } from "@/constants/users";

import { defineModel, type Timestamps } from "./shared";

export const OTP_TTL_SECONDS = 5 * 60;
export const OTP_MAX_ATTEMPTS = 5;

export interface IOtp extends Timestamps {
  _id: Types.ObjectId;
  /** E.164 */
  phone: string;
  purpose: OtpPurpose;
  /** `hashToken(code)` — never store the plain code. */
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  /** TTL index removes the document after this time. */
  expiresAt: Date;
  consumedAt?: Date | null;
  ip?: string | null;
}

export type OtpDoc = HydratedDocument<IOtp>;

const otpSchema = new Schema<IOtp>(
  {
    phone: { type: String, required: true, trim: true },
    purpose: { type: String, enum: OTP_PURPOSES, required: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: OTP_MAX_ATTEMPTS },
    expiresAt: { type: Date, required: true, default: () => new Date(Date.now() + OTP_TTL_SECONDS * 1000) },
    consumedAt: { type: Date, default: null },
    ip: { type: String, default: null },
  },
  { timestamps: true, versionKey: false }
);

otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
otpSchema.index({ phone: 1, purpose: 1, createdAt: -1 });

const Otp = defineModel<IOtp>("Otp", otpSchema);
export { Otp };
export default Otp;
