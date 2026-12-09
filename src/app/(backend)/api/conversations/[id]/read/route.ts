import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { markConversationRead } from "@/services/conversations";

/** POST /api/conversations/:id/read — clears the unread count. */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  return ok(await markConversationRead(sellerId, (await params).id));
});
