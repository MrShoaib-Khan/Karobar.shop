import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { markFakeOrder } from "@/services/risk";
import { fakeOrderSchema } from "@/validators/returns";

/** POST /api/returns/order/:orderId/fake { fake, block?, reason? } → the customer's new risk. */
export const POST = withApi<{ orderId: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { orderId } = await params;
  const body = await parseBody(req, fakeOrderSchema);
  return ok(await markFakeOrder(sellerId, orderId, body, actor), { message: body.fake ? "Marked as fake order" : "Fake-order mark removed" });
});
