import { ok, parseBody, withApi } from "@/lib/api";
import { clientIp } from "@/lib/auth";
import { TRACK_SESSION_COOKIE, reportNotReceived } from "@/services/returns";
import { notReceivedSchema } from "@/validators/returns";

/** Public (OTP-verified): POST /api/track/:token/not-received { description } — "delivered but not received". */
export const POST = withApi<{ token: string }>(async (req, { params }) => {
  const { token } = await params;
  const body = await parseBody(req, notReceivedSchema);
  const request = await reportNotReceived(token, body, { sessionCookie: req.cookies.get(TRACK_SESSION_COOKIE)?.value, ip: clientIp(req) });
  return ok(request, { status: 201, message: "The seller has been told" });
});
