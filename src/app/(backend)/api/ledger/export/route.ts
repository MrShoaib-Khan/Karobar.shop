import { parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { exportLedgerCsv } from "@/services/ledger";
import { pkToday } from "@/services/orders/format";
import { ledgerQuerySchema } from "@/validators/payments";

/** GET /api/ledger/export?<same filters as the list> → CSV download. */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const csv = await exportLedgerCsv(sellerId, parseQuery(req.nextUrl.searchParams, ledgerQuerySchema));
  return new Response(csv, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="karobar-ledger-${pkToday()}.csv"`,
      "cache-control": "no-store",
    },
  });
});
