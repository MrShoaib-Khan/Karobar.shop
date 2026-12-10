import { notFound, ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { advanceMockShipment, mockActionsEnabled } from "@/services/shipping";
import { advanceMockSchema } from "@/validators/shipping";

/** POST /api/shipments/:id/advance { to?, billedWeightGrams? } — dev only: moves a test-courier parcel along. */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  if (!mockActionsEnabled()) throw notFound();
  const { id } = await params;
  const body = await parseBody(req, advanceMockSchema);
  return ok(await advanceMockShipment(sellerId, id, body));
});
