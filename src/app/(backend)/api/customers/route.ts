import { ok, parseBody, parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { createCustomer, listCustomers } from "@/services/customers";
import { customerCreateSchema, customerListQuerySchema } from "@/validators/customers";

/** GET /api/customers?search=&segment=&status=&page=&limit= */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const query = parseQuery(req.nextUrl.searchParams, customerListQuerySchema);
  return ok(await listCustomers(sellerId, query));
});

/** POST /api/customers */
export const POST = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const body = await parseBody(req, customerCreateSchema);
  return ok(await createCustomer(sellerId, body), { status: 201, message: "Customer added" });
});
