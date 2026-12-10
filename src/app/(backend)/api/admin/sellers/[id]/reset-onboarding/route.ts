import { ok, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { audit, resetOnboarding } from "@/services/admin";

/** Sends the seller back to the first setup step on their next visit. */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const sellerId = toObjectId((await params).id, "Seller");
  const change = await resetOnboarding(sellerId);
  await audit(req, adminId, "seller.onboarding_reset", sellerId, change);
  return ok({ onboarding: change.after });
});
