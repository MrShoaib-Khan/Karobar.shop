import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { acceptReturn } from "@/services/shipping";

/** POST /api/shipments/:id/accept-return — order becomes returned (and restocked) when the courier confirms. */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  return ok(await acceptReturn(sellerId, id, actor), { message: "Return accepted" });
});
