import { ok, parseBody, tooManyRequests, withApi } from "@/lib/api";
import { clientIp, setSessionCookie } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { loginUser } from "@/services/auth";
import { loginSchema } from "@/validators/auth";

export const POST = withApi(async (req) => {
  const input = await parseBody(req, loginSchema);

  const limit = await rateLimit(`login:${clientIp(req)}`, 20, 15 * 60);
  if (!limit.allowed) throw tooManyRequests("Too many login attempts. Please wait a few minutes.", (limit.resetAt.getTime() - Date.now()) / 1000);

  const { token, user, redirectTo } = await loginUser(input);
  return setSessionCookie(ok({ user, redirectTo }, { status: 200, message: "Login successful" }), token);
});
