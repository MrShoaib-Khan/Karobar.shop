import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { escalateReturn } from "@/services/returns";
import { escalateSchema } from "@/validators/returns";

/** POST /api/returns/:id/escalate { reason } — send to Karobar support. */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const body = await parseBody(req, escalateSchema);
  return ok(await escalateReturn(sellerId, id, body, actor), { message: "Sent to Karobar support" });
});
