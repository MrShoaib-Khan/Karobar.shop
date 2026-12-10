import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getCustomerRisk } from "@/services/risk";

/** GET /api/risk/customers/:id → { score, level, reasons, isBlocked, fakeOrderIds } */
export const GET = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getCustomerRisk(sellerId, (await params).id));
});
