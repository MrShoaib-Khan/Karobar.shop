import { ok, withApi } from "@/lib/api";
import { clientIp } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getPayPage } from "@/services/payments";

type Params = { token: string };

/** GET /api/pay/:token — public (no login): order summary, amount due and the shop's payment methods. */
export const GET = withApi<Params>(async (req, { params }) => {
  const { token } = await params;
  await enforceRateLimit(`pay-view:ip:${clientIp(req)}`, 120, 600, "Too many requests. Please wait a few minutes.");
  const data = await getPayPage(token);
  return ok(data, { headers: { "cache-control": "no-store", "x-robots-tag": "noindex" } });
});
