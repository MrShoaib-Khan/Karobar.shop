import { ok, parseBody, parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { createOrder, listOrders } from "@/services/orders";
import { createOrderSchema, orderListQuerySchema } from "@/validators/orders";

/** GET /api/orders?status=&channel=&paymentMethod=&paymentStatus=&from=&to=&search=&page=&limit= */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const query = parseQuery(req.nextUrl.searchParams, orderListQuerySchema);
  return ok(await listOrders(sellerId, query));
});

/** POST /api/orders — manual order. */
export const POST = withApi(async (req) => {
  const { sellerId, actor } = await requireSeller(req);
  const body = await parseBody(req, createOrderSchema);
  const order = await createOrder(sellerId, body, actor);
  return ok(order, { status: 201, message: `Order ${order.orderNumber} created` });
});
