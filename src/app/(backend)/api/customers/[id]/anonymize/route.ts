import { z } from "zod";

import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { anonymizeCustomer } from "@/services/privacy";

const bodySchema = z.object({ confirm: z.literal(true, { error: "Please confirm the deletion" }) });

/**
 * POST /api/customers/:id/anonymize { confirm: true } — deletes the customer's personal data
 * (customer, orders, shipments, conversations, payments, returns, refunds) and keeps amounts and
 * statuses. 409 ORDERS_IN_PROGRESS while an order is still open; 409 ALREADY_DELETED when done.
 */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  await parseBody(req, bodySchema);
  return ok(await anonymizeCustomer(sellerId, id, actor), { message: "Customer data deleted" });
});
