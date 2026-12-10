import { ok, withApi } from "@/lib/api";
import { clientIp, getSession, setSessionCookie, stopImpersonation } from "@/lib/auth";

/** Returns to the admin's own session. */
export const POST = withApi(async (req) => {
  const session = await getSession(req);
  const { token, maxAge } = await stopImpersonation(req, { ip: clientIp(req) });
  // Back to the seller's page in the admin console.
  const redirectTo = session?.userId ? `/admin/sellers/${session.userId}` : "/admin";
  return setSessionCookie(ok({ redirectTo }), token, maxAge);
});
