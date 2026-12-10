import { ok, withApi } from "@/lib/api";
import { clientIp } from "@/lib/auth";
import { TRACK_SESSION_COOKIE, getTrackView } from "@/services/returns";

/** Public: GET /api/track/:token → order status, items, courier, masked address, return options. No login. */
export const GET = withApi<{ token: string }>(async (req, { params }) => {
  const { token } = await params;
  const data = await getTrackView(token, { sessionCookie: req.cookies.get(TRACK_SESSION_COOKIE)?.value, ip: clientIp(req) });
  return ok(data, { headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
});
