import { z } from "zod";

import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { cancelShipment } from "@/services/shipping";
import { optionalText } from "@/validators/customers";

/** POST /api/shipments/:id/cancel { reason? } — free before pickup; after pickup → 409 RTO_WARNING. */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const { reason } = await parseBody(req, z.object({ reason: optionalText(300, "Reason") }));
  return ok(await cancelShipment(sellerId, id, actor, { reason }), { message: "Courier booking cancelled" });
});
