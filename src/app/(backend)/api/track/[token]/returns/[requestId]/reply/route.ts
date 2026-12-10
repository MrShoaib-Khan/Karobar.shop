import { ok, withApi } from "@/lib/api";
import { clientIp } from "@/lib/auth";
import { TRACK_SESSION_COOKIE, replyToRequest } from "@/services/returns";
import { readJsonOrForm } from "@/services/returns/http";

/** Public (OTP-verified): POST /api/track/:token/returns/:requestId/reply — multipart `data` ({ text }) + `photos`, or JSON. */
export const POST = withApi<{ token: string; requestId: string }>(async (req, { params }) => {
  const { token, requestId } = await params;
  const { data, files } = await readJsonOrForm(req);
  return ok(await replyToRequest(token, requestId, data as { text: string }, files, { sessionCookie: req.cookies.get(TRACK_SESSION_COOKIE)?.value, ip: clientIp(req) }), {
    message: "Reply sent",
  });
});
