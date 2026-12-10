import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getOrderReturns } from "@/services/returns";

/** GET /api/returns/order/:orderId → requests, refunds, claims, risk and refundable amount for the order screen. */
export const GET = withApi<{ orderId: string }>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getOrderReturns(sellerId, (await params).orderId));
});
