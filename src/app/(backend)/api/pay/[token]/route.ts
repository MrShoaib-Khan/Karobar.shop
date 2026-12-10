import { ok, withApi } from "@/lib/api";
import { getPayPage } from "@/services/payments";

type Params = { token: string };

/** GET /api/pay/:token — public (no login): order summary, amount due and the shop's payment methods. */
export const GET = withApi<Params>(async (req, { params }) => {
  void req.headers; // request-time data: never prerendered
  const { token } = await params;
  const data = await getPayPage(token);
  return ok(data, { headers: { "cache-control": "no-store", "x-robots-tag": "noindex" } });
});
