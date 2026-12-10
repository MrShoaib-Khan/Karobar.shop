import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { cancelOrderWithRefund } from "@/services/refunds/cancel";
import { cancelWithRefundSchema } from "@/validators/returns";

/**
 * POST /api/returns/order/:orderId/cancel { reason?, acceptRto? } → { order, refund }
 * Before pickup: cancelled + restocked. After pickup: 409 RTO_WARNING unless acceptRto.
 * Prepaid orders get a full refund record.
 */
export const POST = withApi<{ orderId: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { orderId } = await params;
  const { reason, acceptRto } = await parseBody(req, cancelWithRefundSchema);
  return ok(await cancelOrderWithRefund(sellerId, orderId, actor, { reason, acceptRto }));
});
