import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { receiveReturn } from "@/services/returns";
import { receiveReturnSchema } from "@/validators/returns";

/** POST /api/returns/:id/receive { action: restock|write_off, note? } — the returned parcel arrived. */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const body = await parseBody(req, receiveReturnSchema);
  return ok(await receiveReturn(sellerId, id, body, actor), { message: "Item marked as received" });
});
