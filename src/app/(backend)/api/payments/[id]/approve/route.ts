import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { approvePayment } from "@/services/payments";
import { approvePaymentSchema } from "@/validators/payments";

type Params = { id: string };

/** POST /api/payments/:id/approve { amount? } — approve a proof for the amount actually received. */
export const POST = withApi<Params>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const body = await parseBody(req, approvePaymentSchema);
  return ok(await approvePayment(sellerId, id, body, actor), { message: "Payment approved" });
});
