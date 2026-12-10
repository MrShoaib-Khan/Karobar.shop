import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { rejectReturn } from "@/services/returns";
import { rejectReturnSchema } from "@/validators/returns";

/** POST /api/returns/:id/reject { reason } — the reason is shown to the customer. */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const body = await parseBody(req, rejectReturnSchema);
  return ok(await rejectReturn(sellerId, id, body, actor), { message: "Request rejected" });
});
