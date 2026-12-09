import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { updateAccount } from "@/services/settings";
import { accountSchema } from "@/validators/settings";

/** PATCH { fullName?, email? ("" removes it) } → settings snapshot. */
export const PATCH = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const input = await parseBody(req, accountSchema);
  return ok(await updateAccount(sellerId, input), { message: "Saved" });
});
