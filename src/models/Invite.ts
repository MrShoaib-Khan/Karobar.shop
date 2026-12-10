import { Schema, type HydratedDocument, type Types } from "mongoose";

import { INVITE_STATUSES, type InviteStatus } from "@/constants/users";

import { planTermsDefinition, type IPlanTerms } from "./PricingPlan";
import { defineModel, type Timestamps } from "./shared";

export const INVITE_TTL_DAYS = 14;

/** Admin invitation for a new seller, carrying the plan they'll start on. */
export interface IInvite extends Timestamps {
  _id: Types.ObjectId;
  email?: string | null;
  /** E.164 */
  phone?: string | null;
  fullName?: string | null;
  businessName: string;
  /** `hashToken(token)`; the plain token only appears in the invite link. */
  tokenHash: string;
  expiresAt: Date;
  status: InviteStatus;
  /** Admin user id. */
  invitedBy: Types.ObjectId;
  /** Plan snapshot applied as the seller's PricingPlan on acceptance. */
  plan: IPlanTerms;
  acceptedAt?: Date | null;
  acceptedUserId?: Types.ObjectId | null;
  revokedAt?: Date | null;
  message?: string | null;
  // --- Phase 4B ---
  /** The plain token, encrypted (lib/crypto) so the admin can copy/share the link again. Never sent to sellers. */
  tokenEncrypted?: string | null;
  /** When the deal was agreed / until when it holds (copied onto the PricingPlan on acceptance). */
  planAgreedAt?: Date | null;
  planValidUntil?: Date | null;
  /** How the link was last sent ("sms", "email") and how many times. */
  sentVia?: string[];
  lastSentAt?: Date | null;
  sendCount?: number;
  /** The landing-page lead this invite was sent to (Admin → Leads). */
  leadId?: Types.ObjectId | null;
}

export type InviteDoc = HydratedDocument<IInvite>;

const inviteSchema = new Schema<IInvite>(
  {
    email: { type: String, trim: true, lowercase: true, default: null },
    phone: { type: String, trim: true, default: null },
    fullName: { type: String, trim: true, default: null },
    businessName: { type: String, required: true, trim: true, maxlength: 100 },
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true, default: () => new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000) },
    status: { type: String, enum: INVITE_STATUSES, default: "pending" },
    invitedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    plan: { type: new Schema<IPlanTerms>(planTermsDefinition, { _id: false }), required: true },
    acceptedAt: { type: Date, default: null },
    acceptedUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    revokedAt: { type: Date, default: null },
    message: { type: String, trim: true, maxlength: 1000, default: null },
    tokenEncrypted: { type: String, default: null, select: false },
    planAgreedAt: { type: Date, default: null },
    planValidUntil: { type: Date, default: null },
    sentVia: { type: [String], default: [] },
    lastSentAt: { type: Date, default: null },
    sendCount: { type: Number, default: 0 },
    leadId: { type: Schema.Types.ObjectId, ref: "Lead", default: null },
  },
  { timestamps: true, versionKey: false }
);

inviteSchema.pre("validate", function () {
  if (!this.email && !this.phone) this.invalidate("email", "An invite needs an email or a phone number");
});

inviteSchema.index({ tokenHash: 1 }, { unique: true });
inviteSchema.index({ status: 1, createdAt: -1 });
inviteSchema.index({ email: 1 }, { partialFilterExpression: { email: { $type: "string" } } });
inviteSchema.index({ phone: 1 }, { partialFilterExpression: { phone: { $type: "string" } } });

const Invite = defineModel<IInvite>("Invite", inviteSchema);
export { Invite };
export default Invite;
