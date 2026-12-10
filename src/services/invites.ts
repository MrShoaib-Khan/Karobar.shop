import type { ClientSession, Types } from "mongoose";

import { HttpError } from "@/lib/api/errors";
import { hashToken } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import AdminAuditLog from "@/models/AdminAuditLog";
import Invite, { type IInvite } from "@/models/Invite";
import PricingPlan from "@/models/PricingPlan";
import { convertLeadForInvite } from "@/services/admin/leads";

export const inviteInvalid = () =>
  new HttpError(404, "This invite link isn't valid. Please check the link or ask us for a new one.", { code: "INVITE_INVALID" });
export const inviteExpired = () =>
  new HttpError(410, "This invite link has expired. Please ask us for a new one.", { code: "INVITE_EXPIRED" });
export const inviteUsed = () =>
  new HttpError(409, "This invite has already been used. Please log in instead.", { code: "INVITE_USED" });
export const inviteRevoked = () =>
  new HttpError(410, "This invite was cancelled. Please contact us for a new one.", { code: "INVITE_REVOKED" });

/** Loads a pending, unexpired invite by its plain token, or throws a clear 4xx. */
export async function findUsableInvite(token: string): Promise<IInvite> {
  await connectDB();
  if (!token || token.length < 10) throw inviteInvalid();
  const invite = await Invite.findOne({ tokenHash: hashToken(token) }).lean<IInvite>();
  if (!invite) throw inviteInvalid();
  if (invite.status === "accepted") throw inviteUsed();
  if (invite.status === "revoked") throw inviteRevoked();
  if (invite.status === "expired" || invite.expiresAt.getTime() <= Date.now()) throw inviteExpired();
  return invite;
}

/** What the sign-up page may show and pre-fill (no plan amounts). */
export function invitePreview(invite: IInvite) {
  return {
    businessName: invite.businessName,
    fullName: invite.fullName ?? null,
    email: invite.email ?? null,
    phone: invite.phone ?? null,
    planType: invite.plan.planType,
    message: invite.message ?? null,
    expiresAt: invite.expiresAt.toISOString(),
  };
}

/**
 * Inside the sign-up transaction: marks the invite accepted (only if still pending and unexpired),
 * creates the seller's PricingPlan from the invite's plan snapshot and logs it for the admin.
 */
export async function acceptInvite(
  invite: IInvite,
  sellerId: Types.ObjectId,
  options: { session: ClientSession; ip?: string | null }
): Promise<void> {
  const now = new Date();
  const accepted = await Invite.findOneAndUpdate(
    { _id: invite._id, status: "pending", expiresAt: { $gt: now } },
    { $set: { status: "accepted", acceptedAt: now, acceptedUserId: sellerId } },
    { session: options.session, returnDocument: "after" }
  ).lean();
  if (!accepted) throw inviteUsed();
  await convertLeadForInvite(invite, sellerId, options.session, now);

  const { planType, commissionPercent, monthlyFee, aiFeePerOrder, shippingMarkupPercent, freeOrdersPerMonth, notes } = invite.plan;
  await PricingPlan.create(
    [
      {
        sellerId,
        planType,
        commissionPercent,
        monthlyFee,
        aiFeePerOrder,
        shippingMarkupPercent,
        freeOrdersPerMonth,
        notes,
        isActive: true,
        agreedAt: invite.planAgreedAt ?? now,
        validFrom: now,
        validUntil: invite.planValidUntil ?? null,
        version: 1,
        changeNote: "Plan from the invite",
        createdBy: invite.invitedBy,
      },
    ],
    { session: options.session }
  );

  await AdminAuditLog.create(
    [
      {
        adminId: invite.invitedBy,
        action: "invite.accept",
        targetSellerId: sellerId,
        details: { inviteId: invite._id.toString(), planType, businessName: invite.businessName },
        ip: options.ip ?? null,
        at: now,
      },
    ],
    { session: options.session }
  );
}
