import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { failRefund } from "@/services/refunds";
import { failRefundSchema } from "@/validators/returns";

/** POST /api/refunds/:id/fail { reason } — the payment didn't go through. */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const body = await parseBody(req, failRefundSchema);
  return ok(await failRefund(sellerId, id, body, actor), { message: "Refund marked as failed" });
});
