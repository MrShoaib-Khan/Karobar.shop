import { withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { productCsvTemplate } from "@/services/products";

/** `GET /api/products/import/template` → example CSV with the expected columns. */
export const GET = withApi(async (req) => {
  await requireSeller(req);
  return new Response(productCsvTemplate(), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="karobar-products-template.csv"',
      "Cache-Control": "no-store",
    },
  });
});
