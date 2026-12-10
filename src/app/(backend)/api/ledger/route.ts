import { ok, parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { listLedger } from "@/services/ledger";
import { ledgerQuerySchema } from "@/validators/payments";

/** GET /api/ledger?type=&direction=&status=&courier=&from=&to=&search=&page=&limit= */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await listLedger(sellerId, parseQuery(req.nextUrl.searchParams, ledgerQuerySchema)));
});
