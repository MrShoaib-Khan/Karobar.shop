import { z } from "zod";

import { ok, parseBody, tooManyRequests, withApi } from "@/lib/api";
import { clientIp, setSessionCookie } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { signupWithOtp } from "@/services/auth";
import { signupSchema } from "@/validators/auth";

/** Accepts the older `phoneNumber` field name as well as `phone`. */
const registerBody = z.preprocess(
  (body) => (body && typeof body === "object" && !("phone" in body) && "phoneNumber" in body ? { ...body, phone: (body as { phoneNumber: unknown }).phoneNumber } : body),
  signupSchema
);

/**
 * POST { fullName, businessName, phone, code, email?, password?, inviteToken? } → 201 { user, redirectTo }.
 * The phone must first get a sign-up code from /api/auth/otp/request (purpose "signup").
 */
export const POST = withApi(async (req) => {
  const input = await parseBody(req, registerBody);

  const limit = await rateLimit(`register:${clientIp(req)}`, 10, 60 * 60);
  if (!limit.allowed) throw tooManyRequests("Too many sign-ups from this network. Please try again later.", (limit.resetAt.getTime() - Date.now()) / 1000);

  const { token, user, redirectTo } = await signupWithOtp(input, { ip: clientIp(req) });
  return setSessionCookie(ok({ user, redirectTo }, { status: 201, message: "Account created successfully" }), token);
});
