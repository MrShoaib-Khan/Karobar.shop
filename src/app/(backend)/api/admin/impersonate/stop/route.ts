import { ok, withApi } from "@/lib/api";
import { clientIp, setSessionCookie, stopImpersonation } from "@/lib/auth";

/** Returns to the admin's own session. */
export const POST = withApi(async (req) => {
  const { token, maxAge } = await stopImpersonation(req, { ip: clientIp(req) });
  return setSessionCookie(ok({ redirectTo: "/admin" }), token, maxAge);
});
