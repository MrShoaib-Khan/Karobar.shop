import { ok, parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { listReturns } from "@/services/returns";
import { returnListQuerySchema } from "@/validators/returns";

/** GET /api/returns?tab=needs_review|awaiting_item|completed|disputes&page&limit&search → { items, total, page, limit, counts } */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await listReturns(sellerId, parseQuery(req.nextUrl.searchParams, returnListQuerySchema)));
});
