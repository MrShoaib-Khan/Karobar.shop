import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { bookShipment } from "@/services/shipping";
import { bookShipmentSchema } from "@/validators/shipping";

/** POST /api/shipping/book { orderId, courier?, weightGrams?, dimensionsCm?, pieces?, codAmount?, fragile?, contents? } */
export const POST = withApi(async (req) => {
  const { sellerId, actor } = await requireSeller(req);
  const body = await parseBody(req, bookShipmentSchema);
  const shipment = await bookShipment(sellerId, body, actor);
  return ok(shipment, { status: 201, message: `Booked with ${shipment.courierName} — ${shipment.trackingNumber}` });
});
