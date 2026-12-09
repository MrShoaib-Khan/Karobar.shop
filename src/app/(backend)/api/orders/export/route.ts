import { parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { exportOrdersCsv } from "@/services/orders";
import { orderListQuerySchema } from "@/validators/orders";

/** GET /api/orders/export?<same filters as the list> → CSV download. */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const query = parseQuery(req.nextUrl.searchParams, orderListQuerySchema);
  const { csv, filename, count } = await exportOrdersCsv(sellerId, query);
  return new Response(csv, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
      "x-total-count": String(count),
    },
  });
});
