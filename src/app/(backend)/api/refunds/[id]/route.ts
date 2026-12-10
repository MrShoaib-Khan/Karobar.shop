import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getRefund } from "@/services/refunds";

/** GET /api/refunds/:id */
export const GET = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getRefund(sellerId, (await params).id));
});
