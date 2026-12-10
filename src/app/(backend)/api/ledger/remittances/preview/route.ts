import { ok, withApi, badRequest } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { previewRemittance } from "@/services/ledger";

/** POST /api/ledger/remittances/preview — same body as recording; returns the matching without saving. */
export const POST = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const body = await req.json().catch(() => {
    throw badRequest("Request body must be valid JSON", undefined, "INVALID_JSON");
  });
  return ok(await previewRemittance(sellerId, body));
});
