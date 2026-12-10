import type { Types } from "mongoose";

import { clientIp } from "@/lib/auth";
import { logAdminAction, type AdminAction } from "@/models/AdminAuditLog";

/** Writes one admin activity entry (with the request IP). */
export function audit(
  req: { headers: Headers },
  adminId: Types.ObjectId,
  action: AdminAction,
  targetSellerId: Types.ObjectId | string | null,
  details: Record<string, unknown> | null = null
) {
  return logAdminAction({ adminId, action, targetSellerId, details, ip: clientIp(req) });
}

/** JSON-safe snapshot of plan terms for before/after details. */
export function planDetails(p: { planType: string; commissionPercent: number; monthlyFee: number; aiFeePerOrder: number; shippingMarkupPercent: number; freeOrdersPerMonth: number } | null | undefined) {
  if (!p) return { planType: "free (no plan)" };
  const { planType, commissionPercent, monthlyFee, aiFeePerOrder, shippingMarkupPercent, freeOrdersPerMonth } = p;
  return { planType, commissionPercent, monthlyFee, aiFeePerOrder, shippingMarkupPercent, freeOrdersPerMonth };
}
