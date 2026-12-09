import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getSettings } from "@/services/settings";

/** GET → { profile, operatingHours, account, orders, onboarding, deletionRequestedAt } for the session's seller. */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getSettings(sellerId));
});
