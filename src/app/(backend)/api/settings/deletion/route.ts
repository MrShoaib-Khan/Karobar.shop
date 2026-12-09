import { forbidden, ok, parseBody, withApi } from "@/lib/api";
import { clearSessionCookie, requireSeller } from "@/lib/auth";
import { requestAccountDeletion } from "@/services/settings";
import { deletionRequestSchema } from "@/validators/settings";

/**
 * POST { confirm: true, reason? } → { deletionRequestedAt }. Marks the account for deletion,
 * deactivates it and logs out. An admin processes the request later.
 */
export const POST = withApi(async (req) => {
  const { sellerId, impersonatorId } = await requireSeller(req);
  if (impersonatorId) throw forbidden("Only the seller can request account deletion. Ask them to do it from their own login.");
  const { reason } = await parseBody(req, deletionRequestSchema);
  const result = await requestAccountDeletion(sellerId, reason);
  return clearSessionCookie(ok(result, { message: "Deletion requested" }));
});
