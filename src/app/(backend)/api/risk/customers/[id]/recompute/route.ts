import { ok, toObjectId, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getCustomerRisk, recomputeRisk } from "@/services/risk";

/** POST /api/risk/customers/:id/recompute → fresh risk score. */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const { id } = await params;
  await getCustomerRisk(sellerId, id); // 404 for another seller's customer
  return ok(await recomputeRisk(sellerId, toObjectId(id, "Customer")));
});
