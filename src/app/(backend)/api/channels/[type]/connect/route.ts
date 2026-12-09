import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { connectChannel } from "@/services/channels";
import { connectSchemaFor } from "@/validators/channels";

import { channelTypeParam, type ChannelParams } from "../../params";

/** POST /api/channels/:type/connect { mode: "demo" } | { mode: "meta", accountId, businessAccountId?, accessToken } */
export const POST = withApi<ChannelParams>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const type = await channelTypeParam(params);
  const body = await parseBody(req, connectSchemaFor(type));
  const result = await connectChannel(sellerId, type, body);
  return ok(result, { message: result.test.message });
});
