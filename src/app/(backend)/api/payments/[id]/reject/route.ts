import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { rejectPayment } from "@/services/payments";
import { rejectPaymentSchema } from "@/validators/payments";

type Params = { id: string };

/** POST /api/payments/:id/reject { reason } — the customer sees the reason on the pay page. */
export const POST = withApi<Params>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const { reason } = await parseBody(req, rejectPaymentSchema);
  return ok(await rejectPayment(sellerId, id, reason, actor), { message: "Payment rejected" });
});
