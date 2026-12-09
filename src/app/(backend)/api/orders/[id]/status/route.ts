import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { transitionOrder } from "@/services/orders";
import { transitionOrderSchema } from "@/validators/orders";

/** POST /api/orders/:id/status { to, note?, reason? } — allowed moves only (409 INVALID_TRANSITION). */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const { to, note, reason } = await parseBody(req, transitionOrderSchema);
  return ok(await transitionOrder(sellerId, id, to, actor, { note, reason }));
});
