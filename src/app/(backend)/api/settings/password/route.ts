import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { changePassword } from "@/services/settings";
import { passwordChangeSchema } from "@/validators/settings";

/** POST { currentPassword?, newPassword } → { changed: true }. currentPassword is required when the account has one. */
export const POST = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const input = await parseBody(req, passwordChangeSchema);
  await changePassword(sellerId, input);
  return ok({ changed: true }, { message: "Password updated" });
});
