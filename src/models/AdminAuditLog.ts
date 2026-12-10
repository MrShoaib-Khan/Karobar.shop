import { Schema, type HydratedDocument, type Types } from "mongoose";

import { defineModel } from "./shared";

export const ADMIN_ACTIONS = [
  "impersonation.start",
  "impersonation.stop",
  "invite.create",
  "invite.revoke",
  "invite.accept",
  "plan.update",
  "charge.create",
  "charge.update",
  "invoice.create",
  "invoice.payment",
  "seller.update",
  "seller.deactivate",
  "rate_card.update",
  // Phase 4B
  "invite.resend",
  "plan.schedule",
  "plan.cancel_scheduled",
  "charge.paid",
  "charge.waive",
  "charge.cancel",
  "invoice.issue",
  "invoice.void",
  "billing.run",
  "seller.suspend",
  "seller.reactivate",
  "seller.onboarding_reset",
  "seller.delete",
  "seller.message",
  "seller.note",
  "lead.update",
  "other",
] as const;
export type AdminAction = (typeof ADMIN_ACTIONS)[number];

/** Append-only log of admin actions (one document per action). */
export interface IAdminAuditLog {
  _id: Types.ObjectId;
  adminId: Types.ObjectId;
  action: AdminAction;
  targetSellerId?: Types.ObjectId | null;
  details?: Record<string, unknown> | null;
  ip?: string | null;
  at: Date;
}

export type AdminAuditLogDoc = HydratedDocument<IAdminAuditLog>;

const adminAuditLogSchema = new Schema<IAdminAuditLog>(
  {
    adminId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, enum: ADMIN_ACTIONS, required: true },
    targetSellerId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    details: { type: Schema.Types.Mixed, default: null },
    ip: { type: String, default: null },
    at: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

adminAuditLogSchema.index({ at: -1 });
adminAuditLogSchema.index({ adminId: 1, at: -1 });
adminAuditLogSchema.index({ targetSellerId: 1, at: -1 });
adminAuditLogSchema.index({ action: 1, at: -1 });

const AdminAuditLog = defineModel<IAdminAuditLog>("AdminAuditLog", adminAuditLogSchema);

export async function logAdminAction(entry: {
  adminId: Types.ObjectId | string;
  action: AdminAction;
  targetSellerId?: Types.ObjectId | string | null;
  details?: Record<string, unknown> | null;
  ip?: string | null;
}) {
  return AdminAuditLog.create({ ...entry, at: new Date() });
}

export { AdminAuditLog };
export default AdminAuditLog;
