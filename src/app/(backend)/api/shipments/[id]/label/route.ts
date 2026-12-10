import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getLabelData } from "@/services/shipping";

/** GET /api/shipments/:id/label — data for the printable label / AWB. */
export const GET = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const { id } = await params;
  return ok(await getLabelData(sellerId, id));
});
