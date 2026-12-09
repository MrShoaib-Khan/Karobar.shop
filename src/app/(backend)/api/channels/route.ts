import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getChannelsOverview } from "@/services/channels";

/** GET /api/channels → { channels: [whatsapp, instagram], setup } (tokens are never returned). */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getChannelsOverview(sellerId, req.nextUrl.origin));
});
