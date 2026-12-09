import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getAgentStats } from "@/services/agent";

/** `GET /api/agent/stats` → messages handled and orders booked by the AI (today / last 7 days) + recent activity. */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getAgentStats(sellerId));
});
