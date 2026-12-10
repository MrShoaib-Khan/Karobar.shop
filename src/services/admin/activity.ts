/** The admin activity log: every switch-in/out, plan, invite, charge, invoice and account action. */
import { Types } from "mongoose";

import { connectDB } from "@/lib/db";
import AdminAuditLog, { type IAdminAuditLog } from "@/models/AdminAuditLog";
import User from "@/models/User";

export const ACTION_LABELS: Record<string, string> = {
  "impersonation.start": "Switched into account",
  "impersonation.stop": "Returned to admin",
  "invite.create": "Invited a business",
  "invite.resend": "Resent an invite",
  "invite.revoke": "Revoked an invite",
  "invite.accept": "Invite accepted",
  "plan.update": "Changed plan",
  "plan.schedule": "Scheduled a plan change",
  "plan.cancel_scheduled": "Withdrew a plan change",
  "charge.create": "Added a charge",
  "charge.paid": "Marked a charge paid",
  "charge.waive": "Waived a charge",
  "charge.cancel": "Cancelled a charge",
  "charge.update": "Updated a charge",
  "invoice.create": "Created an invoice",
  "invoice.issue": "Issued an invoice",
  "invoice.payment": "Recorded a payment",
  "invoice.void": "Voided an invoice",
  "billing.run": "Ran monthly billing",
  "seller.update": "Updated seller",
  "seller.suspend": "Suspended account",
  "seller.reactivate": "Reactivated account",
  "seller.onboarding_reset": "Reset onboarding",
  "seller.delete": "Deleted account data",
  "seller.deactivate": "Deactivated account",
  "seller.message": "Sent a message",
  "seller.note": "Added a note",
  "rate_card.update": "Updated a rate card",
  "lead.update": "Updated a lead",
  other: "Other",
};

/** Filter groups for the activity page. */
export const ACTION_GROUPS: Record<string, string[]> = {
  switch: ["impersonation.start", "impersonation.stop"],
  plan: ["plan.update", "plan.schedule", "plan.cancel_scheduled"],
  invite: ["invite.create", "invite.resend", "invite.revoke", "invite.accept", "lead.update"],
  charge: ["charge.create", "charge.paid", "charge.waive", "charge.cancel", "charge.update"],
  invoice: ["invoice.create", "invoice.issue", "invoice.payment", "invoice.void", "billing.run"],
  account: ["seller.update", "seller.suspend", "seller.reactivate", "seller.onboarding_reset", "seller.delete", "seller.deactivate", "seller.message", "seller.note"],
};

export interface AuditDTO {
  id: string;
  at: string;
  action: string;
  label: string;
  adminId: string;
  adminName: string;
  seller: { id: string; businessName: string } | null;
  details: Record<string, unknown> | null;
  ip: string | null;
}

export async function serializeAudit(logs: IAdminAuditLog[]): Promise<AuditDTO[]> {
  const ids = new Set<string>();
  for (const l of logs) {
    ids.add(l.adminId.toString());
    if (l.targetSellerId) ids.add(l.targetSellerId.toString());
  }
  const users = ids.size ? await User.find({ _id: { $in: [...ids].map((i) => new Types.ObjectId(i)) } }, { fullName: 1, businessName: 1 }).lean() : [];
  const byId = new Map(users.map((u) => [u._id.toString(), u]));
  return logs.map((l) => {
    const admin = byId.get(l.adminId.toString());
    const seller = l.targetSellerId ? byId.get(l.targetSellerId.toString()) : null;
    return {
      id: l._id.toString(),
      at: l.at.toISOString(),
      action: l.action,
      label: ACTION_LABELS[l.action] ?? l.action,
      adminId: l.adminId.toString(),
      adminName: admin?.fullName ?? "Admin",
      seller: l.targetSellerId ? { id: l.targetSellerId.toString(), businessName: seller?.businessName || seller?.fullName || "Seller" } : null,
      details: (l.details as Record<string, unknown> | null) ?? null,
      ip: l.ip ?? null,
    };
  });
}

export async function listActivity(filters: { adminId?: string; sellerId?: string; action?: string; page: number; limit: number; skip: number }) {
  await connectDB();
  const q: Record<string, unknown> = {};
  if (filters.adminId) q.adminId = new Types.ObjectId(filters.adminId);
  if (filters.sellerId) q.targetSellerId = new Types.ObjectId(filters.sellerId);
  if (filters.action) q.action = ACTION_GROUPS[filters.action] ? { $in: ACTION_GROUPS[filters.action] } : filters.action;
  const [rows, total, admins] = await Promise.all([
    AdminAuditLog.find(q).sort({ at: -1, _id: -1 }).skip(filters.skip).limit(filters.limit).lean<IAdminAuditLog[]>(),
    AdminAuditLog.countDocuments(q),
    User.find({ role: "admin" }, { fullName: 1 }).sort({ fullName: 1 }).lean(),
  ]);
  return { items: await serializeAudit(rows), total, admins: admins.map((a) => ({ id: a._id.toString(), name: a.fullName })) };
}
