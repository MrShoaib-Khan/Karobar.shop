import { ok, parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getCodCollections } from "@/services/ledger";
import { codQuerySchema } from "@/validators/payments";

/** GET /api/ledger/cod?courier=&overdue=1 → COD still with couriers, by courier, with due dates. */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getCodCollections(sellerId, parseQuery(req.nextUrl.searchParams, codQuerySchema)));
});
