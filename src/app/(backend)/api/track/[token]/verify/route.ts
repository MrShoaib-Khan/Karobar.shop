import { ok, parseBody, withApi } from "@/lib/api";
import { clientIp } from "@/lib/auth";
import { TRACK_SESSION_COOKIE, verifyTrackOtp } from "@/services/returns";
import { otpVerifySchema } from "@/validators/returns";

/** Public: POST /api/track/:token/verify { code } → sets a 30-minute httpOnly cookie for this order. */
export const POST = withApi<{ token: string }>(async (req, { params }) => {
  const { token } = await params;
  const { code } = await parseBody(req, otpVerifySchema);
  const { session, maxAge } = await verifyTrackOtp(token, code, { ip: clientIp(req) });
  const res = ok({ verified: true }, { message: "Phone confirmed" });
  res.cookies.set({
    name: TRACK_SESSION_COOKIE,
    value: session,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: `/api/track/${token}`,
    maxAge,
  });
  return res;
});
