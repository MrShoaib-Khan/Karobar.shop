import { ok, withApi } from "@/lib/api";
import { clientIp } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { findUsableInvite, invitePreview } from "@/services/invites";

/**
 * GET /api/auth/invites/:token → { businessName, fullName, email, phone, planType, message, expiresAt }
 * 404 INVITE_INVALID · 409 INVITE_USED · 410 INVITE_EXPIRED / INVITE_REVOKED
 */
export const GET = withApi<{ token: string }>(async (req, { params }) => {
  await enforceRateLimit(`invite-lookup:${clientIp(req)}`, 30, 10 * 60);
  const { token } = await params;
  return ok(invitePreview(await findUsableInvite(token)));
});
