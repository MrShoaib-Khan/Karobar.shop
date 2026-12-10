import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { createRefund, listRefunds } from "@/services/refunds";
import { createRefundSchema } from "@/validators/returns";

/** GET /api/refunds?status=pending|completed|failed|cancelled|all&orderId&page&limit */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await listRefunds(sellerId, Object.fromEntries(req.nextUrl.searchParams)));
});

/** POST /api/refunds { orderId, amount, method, reason, items?, destination? } → pending refund. */
export const POST = withApi(async (req) => {
  const { sellerId, actor } = await requireSeller(req);
  const { orderId, ...body } = await parseBody(req, createRefundSchema);
  return ok(await createRefund(sellerId, orderId, body, actor, { source: "manual" }), { status: 201, message: "Refund recorded" });
});
