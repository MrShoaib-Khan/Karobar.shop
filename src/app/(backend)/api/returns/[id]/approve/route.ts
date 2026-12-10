import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { approveReturn } from "@/services/returns";
import { approveReturnSchema } from "@/validators/returns";

/** POST /api/returns/:id/approve { resolution: refund|exchange|reship, items?, amount?, requiresReturn?, exchangeItems?, instructions?, note? } */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const body = await parseBody(req, approveReturnSchema);
  return ok(await approveReturn(sellerId, id, body, actor), { message: "Request approved" });
});
