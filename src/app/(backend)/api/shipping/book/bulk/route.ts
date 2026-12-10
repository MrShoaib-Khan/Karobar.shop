import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { bulkBookShipments } from "@/services/shipping";
import { bulkBookSchema } from "@/validators/shipping";

/** POST /api/shipping/book/bulk { orderIds } — books each with the seller's default courier rule. */
export const POST = withApi(async (req) => {
  const { sellerId, actor } = await requireSeller(req);
  const { orderIds } = await parseBody(req, bulkBookSchema);
  return ok(await bulkBookShipments(sellerId, orderIds, actor));
});
