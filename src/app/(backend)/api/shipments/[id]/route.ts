import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { editShipment, getShipment } from "@/services/shipping";
import { editShipmentSchema } from "@/validators/shipping";

/** GET /api/shipments/:id */
export const GET = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const { id } = await params;
  return ok(await getShipment(sellerId, id));
});

/** PATCH /api/shipments/:id { weightGrams?, dimensionsCm?, pieces?, codAmount?, destination? } — only before pickup. */
export const PATCH = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const body = await parseBody(req, editShipmentSchema);
  return ok(await editShipment(sellerId, id, body, actor), { message: "Parcel updated" });
});
