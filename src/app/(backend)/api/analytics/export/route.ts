import { parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { exportReportCsv } from "@/services/analytics";
import { reportQuerySchema } from "@/validators/analytics";

/** `GET /api/analytics/export?report=…&range=…` → CSV download of that report's table. */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const { report, ...range } = parseQuery(req.nextUrl.searchParams, reportQuerySchema);
  const { csv, filename } = await exportReportCsv(sellerId, report, range);
  return new Response(csv, {
    status: 200,
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${filename}"`, "cache-control": "no-store" },
  });
});
