import { Schema, type Types } from "mongoose";

import { LEAD_STATUSES, type LeadStatus } from "@/constants/leads";

import { defineModel, type Timestamps } from "./shared";

/**
 * A business that asked about pricing on the landing page (collection `leads`). The founders work
 * them from Admin → Leads: new → contacted (an invite was sent or they were called) → converted
 * (signed up from the invite), or lost.
 */
export { LEAD_STATUSES, type LeadStatus };

export interface ILead extends Timestamps {
  _id: Types.ObjectId;
  name: string;
  /** E.164 */
  phone: string;
  businessName?: string | null;
  city?: string | null;
  message?: string | null;
  source: string;
  status: LeadStatus;
  /** Founder's own note ("called, wants a demo on Monday"). */
  note?: string | null;
  contactedAt?: Date | null;
  /** The invite sent from this lead, and the seller account it became. */
  inviteId?: Types.ObjectId | null;
  sellerId?: Types.ObjectId | null;
  convertedAt?: Date | null;
  ip?: string | null;
  userAgent?: string | null;
  notifiedAt?: Date | null;
}

const leadSchema = new Schema<ILead>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, required: true, trim: true },
    businessName: { type: String, trim: true, default: null },
    city: { type: String, trim: true, default: null },
    message: { type: String, trim: true, default: null, maxlength: 1000 },
    source: { type: String, default: "landing" },
    status: { type: String, enum: LEAD_STATUSES, default: "new" },
    note: { type: String, trim: true, default: null, maxlength: 1000 },
    contactedAt: { type: Date, default: null },
    inviteId: { type: Schema.Types.ObjectId, ref: "Invite", default: null },
    sellerId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    convertedAt: { type: Date, default: null },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null, maxlength: 300 },
    notifiedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false, collection: "leads" }
);
leadSchema.index({ createdAt: -1 });
leadSchema.index({ status: 1, createdAt: -1 });
leadSchema.index({ inviteId: 1 }, { sparse: true });

export const Lead = defineModel<ILead>("Lead", leadSchema);
export default Lead;
