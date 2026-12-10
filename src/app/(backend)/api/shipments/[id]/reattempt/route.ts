import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { requestReattempt } from "@/services/shipping";
import { reattemptSchema } from "@/validators/shipping";

/** POST /api/shipments/:id/reattempt { note? } — after a failed delivery. */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const { note } = await parseBody(req, reattemptSchema);
  const result = await requestReattempt(sellerId, id, actor, { note });
  return ok(result, { message: result.reattempt.method === "api" ? "Re-attempt requested from the courier" : "Marked — please contact the courier" });
});
