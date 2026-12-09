import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { setCustomerBlocked } from "@/services/customers";
import { customerBlockSchema } from "@/validators/customers";

/** POST /api/customers/:id/block { blocked: true, reason } | { blocked: false } */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const { id } = await params;
  const body = await parseBody(req, customerBlockSchema);
  return ok(await setCustomerBlocked(sellerId, id, body), { message: body.blocked ? "Customer blocked" : "Customer unblocked" });
});
