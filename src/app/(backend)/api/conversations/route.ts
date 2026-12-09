import { ok, parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { listConversations } from "@/services/conversations";
import { conversationListQuerySchema } from "@/validators/conversations";

/** GET /api/conversations?search=&channel=&filter=all|attention|unread&page=&limit= */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await listConversations(sellerId, parseQuery(req.nextUrl.searchParams, conversationListQuerySchema)));
});
