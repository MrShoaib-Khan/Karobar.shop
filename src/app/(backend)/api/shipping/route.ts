import { ok, parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { listShipping } from "@/services/shipping";
import { shippingListQuerySchema } from "@/validators/shipping";

/** GET /api/shipping?tab=to_book|booked|in_transit|problems|delivered&search=&page=&limit= — Shipping page lists + tab counts. */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await listShipping(sellerId, parseQuery(req.nextUrl.searchParams, shippingListQuerySchema)));
});
