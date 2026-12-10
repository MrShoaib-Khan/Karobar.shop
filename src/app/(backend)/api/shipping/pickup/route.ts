import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { requestPickup } from "@/services/shipping";
import { pickupRequestSchema } from "@/validators/shipping";

/** POST /api/shipping/pickup { shipmentIds } — asks the courier(s) to collect booked parcels. */
export const POST = withApi(async (req) => {
  const { sellerId, actor } = await requireSeller(req);
  const { shipmentIds } = await parseBody(req, pickupRequestSchema);
  return ok(await requestPickup(sellerId, shipmentIds, actor));
});
