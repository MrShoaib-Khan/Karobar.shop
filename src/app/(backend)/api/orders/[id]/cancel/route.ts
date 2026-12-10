import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { cancelOrderWithRefund } from "@/services/refunds/cancel";
import { cancelOrderSchema } from "@/validators/orders";

/**
 * POST /api/orders/:id/cancel { reason?, acceptRto? }
 * Before pickup → cancelled + restock. After pickup → 409 RTO_WARNING unless acceptRto (→ return_initiated).
 * Prepaid orders also get a full refund record (Phase 3C, see /api/returns/order/:id).
 */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const { reason, acceptRto } = await parseBody(req, cancelOrderSchema);
  const { order } = await cancelOrderWithRefund(sellerId, id, actor, { reason, acceptRto });
  return ok(order);
});
