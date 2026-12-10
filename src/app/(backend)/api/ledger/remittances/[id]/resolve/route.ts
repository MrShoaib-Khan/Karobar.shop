import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { resolveRemittanceLine } from "@/services/ledger";
import { resolveLineSchema } from "@/validators/payments";

type Params = { id: string };

/** POST /api/ledger/remittances/:id/resolve { lineId, resolution, writeOff? } — close a mismatch. */
export const POST = withApi<Params>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const body = await parseBody(req, resolveLineSchema);
  return ok(await resolveRemittanceLine(sellerId, id, body, actor), { message: "Marked as sorted" });
});
