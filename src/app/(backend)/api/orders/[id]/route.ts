import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getOrder, updateOrder } from "@/services/orders";
import { updateOrderSchema } from "@/validators/orders";

type Params = { id: string };

/** GET /api/orders/:id */
export const GET = withApi<Params>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const { id } = await params;
  return ok(await getOrder(sellerId, id));
});

/** PATCH /api/orders/:id — edit before pickup (409 ORDER_LOCKED after). */
export const PATCH = withApi<Params>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const body = await parseBody(req, updateOrderSchema);
  return ok(await updateOrder(sellerId, id, body, actor), { message: "Order updated" });
});
