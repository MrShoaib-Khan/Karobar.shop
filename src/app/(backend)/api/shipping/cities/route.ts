import { ok, parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { searchCities } from "@/services/shipping";
import { citySearchSchema } from "@/validators/shipping";

/** GET /api/shipping/cities?search=pindi&limit=10 — city autocomplete (names + aliases). */
export const GET = withApi(async (req) => {
  await requireSeller(req);
  const { search, limit } = parseQuery(req.nextUrl.searchParams, citySearchSchema);
  const cities = await searchCities(search, limit);
  return ok(cities.map((c) => ({ name: c.name, slug: c.slug, province: c.province, isRemote: c.isRemote, couriers: c.servicedBy })));
});
