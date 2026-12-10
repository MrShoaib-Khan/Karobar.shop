import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { completeRefund } from "@/services/refunds";
import { completeRefundSchema } from "@/validators/returns";

/** POST /api/refunds/:id/complete { reference } — the seller paid it (wallet / bank reference). */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const body = await parseBody(req, completeRefundSchema);
  return ok(await completeRefund(sellerId, id, body, actor), { message: "Refund marked as paid" });
});
