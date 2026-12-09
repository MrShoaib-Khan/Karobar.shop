import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { cancelOrder } from "@/services/orders";
import { cancelOrderSchema } from "@/validators/orders";

/**
 * POST /api/orders/:id/cancel { reason?, acceptRto? }
 * Before pickup → cancelled + restock. After pickup → 409 RTO_WARNING unless acceptRto (→ return_initiated).
 */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const { reason, acceptRto } = await parseBody(req, cancelOrderSchema);
  return ok(await cancelOrder(sellerId, id, actor, { reason, acceptRto }));
});
