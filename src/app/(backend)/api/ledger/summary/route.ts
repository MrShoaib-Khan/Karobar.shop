import { ok, parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getLedgerSummary } from "@/services/ledger";
import { summaryQuerySchema } from "@/validators/payments";

/** GET /api/ledger/summary?from=YYYY-MM-DD&to=YYYY-MM-DD (default this month) → expected vs received, net payable. */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getLedgerSummary(sellerId, parseQuery(req.nextUrl.searchParams, summaryQuerySchema)));
});
