import { ok, parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getReport } from "@/services/analytics";
import { reportQuerySchema } from "@/validators/analytics";

/**
 * `GET /api/analytics/reports?report=sales|orders|products|customers|agent|shipping|money&range=today|7d|30d|90d|month|custom[&from=YYYY-MM-DD&to=YYYY-MM-DD]`
 * → the report for the period plus the previous period for comparison.
 */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const { report, ...range } = parseQuery(req.nextUrl.searchParams, reportQuerySchema);
  return ok(await getReport(sellerId, report, range));
});
