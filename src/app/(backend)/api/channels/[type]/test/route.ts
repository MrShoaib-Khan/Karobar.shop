import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { testChannel } from "@/services/channels";

import { channelTypeParam, type ChannelParams } from "../../params";

/** POST /api/channels/:type/test → { channel, test: { ok, message } } */
export const POST = withApi<ChannelParams>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const result = await testChannel(sellerId, await channelTypeParam(params));
  return ok(result, { message: result.test.message });
});
