import { ok, parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getHome } from "@/services/analytics";
import { homeQuerySchema } from "@/validators/analytics";

/** `GET /api/analytics/home?range=today|7d|30d` → dashboard home: attention list, stats, sales chart, recent orders, top products, setup. */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const { range } = parseQuery(req.nextUrl.searchParams, homeQuerySchema);
  return ok(await getHome(sellerId, range));
});
