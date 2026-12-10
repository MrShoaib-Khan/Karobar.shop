import { ok, parseBody, withApi } from "@/lib/api";
import { clientIp } from "@/lib/auth";
import { TRACK_SESSION_COOKIE, customerEscalate } from "@/services/returns";
import { escalateSchema } from "@/validators/returns";

/** Public (OTP-verified): POST /api/track/:token/returns/:requestId/escalate { reason } — ask Karobar support to step in. */
export const POST = withApi<{ token: string; requestId: string }>(async (req, { params }) => {
  const { token, requestId } = await params;
  const body = await parseBody(req, escalateSchema);
  return ok(await customerEscalate(token, requestId, body, { sessionCookie: req.cookies.get(TRACK_SESSION_COOKIE)?.value, ip: clientIp(req) }), { message: "Sent to Karobar support" });
});
