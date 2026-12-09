import { ok, parseBody, withApi } from "@/lib/api";
import { clientIp, setSessionCookie } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { loginWithOtp, signupWithOtp } from "@/services/auth";
import { otpVerifySchema } from "@/validators/auth";

/**
 * POST { purpose: "login", phone, code } → logs in.
 * POST { purpose: "signup", phone, code, fullName, businessName, email?, password?, inviteToken? } → creates the account (201).
 * Both set the session cookie and return { user, redirectTo }.
 */
export const POST = withApi(async (req) => {
  const input = await parseBody(req, otpVerifySchema);
  const ip = clientIp(req);
  if (input.purpose === "login") {
    const { token, user, redirectTo } = await loginWithOtp(input.phone, input.code, { ip });
    return setSessionCookie(ok({ user, redirectTo }, { status: 200, message: "Login successful" }), token);
  }
  await enforceRateLimit(`register:${ip}`, 10, 60 * 60, "Too many sign-ups from this network. Please try again later.");
  const { token, user, redirectTo } = await signupWithOtp(input, { ip });
  return setSessionCookie(ok({ user, redirectTo }, { status: 201, message: "Account created successfully" }), token);
});
