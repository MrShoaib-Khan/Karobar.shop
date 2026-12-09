import { ok, parseBody, withApi } from "@/lib/api";
import { clientIp, requireSeller } from "@/lib/auth";
import { changePhone } from "@/services/settings";
import { phoneChangeSchema } from "@/validators/settings";

/**
 * POST { phone, code } → settings snapshot with the new phone.
 * Get the code first: POST /api/auth/otp/request { phone, purpose: "verify_phone" } (logged in).
 */
export const POST = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const { phone, code } = await parseBody(req, phoneChangeSchema);
  return ok(await changePhone(sellerId, phone, code, { ip: clientIp(req) }), { message: "Phone number updated" });
});
