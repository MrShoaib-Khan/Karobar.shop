import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getCustomer, updateCustomer } from "@/services/customers";
import { customerUpdateSchema } from "@/validators/customers";

type Params = { id: string };

/** GET /api/customers/:id → { customer, orders } */
export const GET = withApi<Params>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const { id } = await params;
  return ok(await getCustomer(sellerId, id));
});

/** PATCH /api/customers/:id */
export const PATCH = withApi<Params>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const { id } = await params;
  const body = await parseBody(req, customerUpdateSchema);
  return ok(await updateCustomer(sellerId, id, body), { message: "Customer saved" });
});
