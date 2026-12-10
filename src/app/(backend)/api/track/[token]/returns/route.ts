import { ok, withApi } from "@/lib/api";
import { clientIp } from "@/lib/auth";
import { TRACK_SESSION_COOKIE, submitReturnRequest } from "@/services/returns";
import { readJsonOrForm } from "@/services/returns/http";
import type { PublicReturnInput } from "@/validators/returns";

/**
 * Public (OTP-verified): POST /api/track/:token/returns — multipart `data` (JSON: items, reason,
 * description, resolution, refundAccount?) + up to 5 `photos`, or plain JSON without photos.
 */
export const POST = withApi<{ token: string }>(async (req, { params }) => {
  const { token } = await params;
  const { data, files } = await readJsonOrForm(req);
  const request = await submitReturnRequest(token, data as PublicReturnInput, files, { sessionCookie: req.cookies.get(TRACK_SESSION_COOKIE)?.value, ip: clientIp(req) });
  return ok(request, { status: 201, message: "Request sent to the seller" });
});
