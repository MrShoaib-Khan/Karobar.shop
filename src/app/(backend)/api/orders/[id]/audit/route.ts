import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getOrderAudit } from "@/services/orders";

/** GET /api/orders/:id/audit — every change, newest first. */
export const GET = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const { id } = await params;
  return ok(await getOrderAudit(sellerId, id));
});
