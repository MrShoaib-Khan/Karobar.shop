import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { listPayments } from "@/services/payments";

/** GET /api/payments?status=submitted&method=&orderId=&page=&limit= → payments (+ order money) and the proofs-to-check count. */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await listPayments(sellerId, Object.fromEntries(req.nextUrl.searchParams)));
});
