import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getBookingContext, getOrderShipments } from "@/services/shipping";

/** GET /api/shipping/orders/:orderId — the order's shipment (if any), booking defaults and courier quotes. */
export const GET = withApi<{ orderId: string }>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const { orderId } = await params;
  const shipments = await getOrderShipments(sellerId, orderId);
  const booking = await getBookingContext(sellerId, orderId);
  return ok({ ...shipments, booking });
});
