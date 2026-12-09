import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { productStats } from "@/services/products";

/** `GET /api/products/stats` → `{ total, active, draft, outOfStock, lowStock }` */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await productStats(sellerId));
});
