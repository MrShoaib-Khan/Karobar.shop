import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { requestMoreInfo } from "@/services/returns";
import { requestInfoSchema } from "@/validators/returns";

/** POST /api/returns/:id/request-info { question } — the customer answers on the tracking page. */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const body = await parseBody(req, requestInfoSchema);
  return ok(await requestMoreInfo(sellerId, id, body, actor), { message: "Question sent to the customer" });
});
