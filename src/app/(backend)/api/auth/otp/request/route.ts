import { ok, parseBody, withApi } from "@/lib/api";
import { clientIp, getSession } from "@/lib/auth";
import { requestOtp } from "@/services/auth";
import { otpRequestSchema } from "@/validators/auth";

/**
 * POST { phone, purpose: "login" | "signup" | "verify_phone" }
 * → { phone, purpose, expiresAt, expiresInSeconds, devCode? }  (devCode only outside production)
 */
export const POST = withApi(async (req) => {
  const input = await parseBody(req, otpRequestSchema);
  const session = input.purpose === "verify_phone" ? await getSession(req) : null;
  const issued = await requestOtp(input, { ip: clientIp(req), session });
  return ok({ ...issued, expiresAt: issued.expiresAt.toISOString() }, { status: 200, message: "Code sent" });
});
