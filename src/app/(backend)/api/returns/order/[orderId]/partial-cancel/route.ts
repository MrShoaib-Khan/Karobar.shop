import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { partialCancelOrder } from "@/services/orders/partial-cancel";
import { partialCancelSchema } from "@/validators/returns";

/** POST /api/returns/order/:orderId/partial-cancel { items: [{ orderItemId, quantity }], reason? } → { order, refund, reducedBy } */
export const POST = withApi<{ orderId: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { orderId } = await params;
  const body = await parseBody(req, partialCancelSchema);
  return ok(await partialCancelOrder(sellerId, orderId, body, actor), { message: "Items cancelled" });
});
