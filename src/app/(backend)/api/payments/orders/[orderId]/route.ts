import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getOrderPayments, markOrderPaid } from "@/services/payments";
import { markPaidSchema } from "@/validators/payments";

type Params = { orderId: string };

/** GET /api/payments/orders/:orderId → paid / due, payments, pay link and WhatsApp messages. */
export const GET = withApi<Params>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const { orderId } = await params;
  return ok(await getOrderPayments(sellerId, orderId, req.nextUrl.origin));
});

/** POST /api/payments/orders/:orderId { amount, method: cash|bank_transfer|jazzcash|easypaisa, reference? } — "Mark as paid". */
export const POST = withApi<Params>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { orderId } = await params;
  const body = await parseBody(req, markPaidSchema);
  return ok(await markOrderPaid(sellerId, orderId, body, actor), { status: 201, message: "Payment recorded" });
});
