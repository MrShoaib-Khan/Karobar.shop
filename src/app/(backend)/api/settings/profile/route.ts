import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { updateProfile } from "@/services/settings";
import { profileSchema } from "@/validators/settings";

/** PATCH { businessName?, category?, description?, city?, province?, address?, contactPhone? } → settings snapshot. */
export const PATCH = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const input = await parseBody(req, profileSchema);
  return ok(await updateProfile(sellerId, input), { message: "Saved" });
});
