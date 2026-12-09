import { withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { exportProductsCsv } from "@/services/products";

/** `GET /api/products/export` → CSV download of every product (same columns as the import). */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const csv = await exportProductsCsv(sellerId);
  const date = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="products-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
