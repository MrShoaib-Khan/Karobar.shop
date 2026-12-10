import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getReturn } from "@/services/returns";

/** GET /api/returns/:id → request detail (photos, refunds, claims, order, risk). */
export const GET = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getReturn(sellerId, (await params).id));
});
