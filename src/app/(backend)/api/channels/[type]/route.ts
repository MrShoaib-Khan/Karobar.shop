import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { disconnectChannel, getChannel, setAgentEnabled } from "@/services/channels";
import { agentToggleSchema } from "@/validators/channels";

import { channelTypeParam, type ChannelParams } from "../params";

/** GET /api/channels/:type */
export const GET = withApi<ChannelParams>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getChannel(sellerId, await channelTypeParam(params)));
});

/** PATCH /api/channels/:type { agentEnabled } */
export const PATCH = withApi<ChannelParams>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const type = await channelTypeParam(params);
  const { agentEnabled } = await parseBody(req, agentToggleSchema);
  return ok(await setAgentEnabled(sellerId, type, agentEnabled), { message: agentEnabled ? "AI agent turned on" : "AI agent turned off" });
});

/** DELETE /api/channels/:type — disconnect. Conversations stay; open ones go to the seller. */
export const DELETE = withApi<ChannelParams>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  return ok(await disconnectChannel(sellerId, await channelTypeParam(params)), { message: "Disconnected" });
});
