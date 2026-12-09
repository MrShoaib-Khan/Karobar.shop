import { ok, parseBody, tooManyRequests, withApi } from "@/lib/api";
import { clientIp, setSessionCookie } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { registerUser } from "@/services/auth";
import { registerSchema } from "@/validators/auth";

export const POST = withApi(async (req) => {
  const input = await parseBody(req, registerSchema);

  const limit = await rateLimit(`register:${clientIp(req)}`, 10, 60 * 60);
  if (!limit.allowed) throw tooManyRequests("Too many sign-ups from this network. Please try again later.", (limit.resetAt.getTime() - Date.now()) / 1000);

  const { token, user } = await registerUser(input);
  return setSessionCookie(ok({ user }, { status: 201, message: "Account created successfully" }), token);
});
