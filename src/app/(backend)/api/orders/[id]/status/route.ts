import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { transitionOrder } from "@/services/orders";
import { cancelOrderWithRefund } from "@/services/refunds/cancel";
import { transitionOrderSchema } from "@/validators/orders";

/**
 * POST /api/orders/:id/status { to, note?, reason? } — allowed moves only (409 INVALID_TRANSITION).
 * `to: "cancelled"` goes through the same cancellation as /cancel (courier booking cancelled,
 * prepaid money refunded), never a bare status change.
 */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const { to, note, reason } = await parseBody(req, transitionOrderSchema);
  if (to === "cancelled") return ok((await cancelOrderWithRefund(sellerId, id, actor, { reason: reason ?? note })).order);
  return ok(await transitionOrder(sellerId, id, to, actor, { note, reason }));
});
