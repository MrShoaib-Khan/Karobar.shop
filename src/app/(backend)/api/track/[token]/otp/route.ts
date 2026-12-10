import { ok, withApi } from "@/lib/api";
import { clientIp } from "@/lib/auth";
import { startTrackOtp } from "@/services/returns";

/** Public: POST /api/track/:token/otp → sends a code to the order's phone { sentTo, expiresInSeconds, devCode? } */
export const POST = withApi<{ token: string }>(async (req, { params }) => {
  const { token } = await params;
  return ok(await startTrackOtp(token, { ip: clientIp(req) }), { message: "Code sent" });
});
