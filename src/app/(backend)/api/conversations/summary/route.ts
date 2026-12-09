import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getInboxSummary } from "@/services/conversations";

/** GET /api/conversations/summary → { unread, needsAttention, badge } for the sidebar badge. */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getInboxSummary(sellerId));
});
