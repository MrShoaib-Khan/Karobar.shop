import { notFound, ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { isSimulatorEnabled } from "@/lib/channels";
import { simulateInbound } from "@/services/channels";
import { simulateSchema } from "@/validators/channels";

import { channelTypeParam, type ChannelParams } from "../../params";

/** Dev only (404 in production): POST /api/channels/:type/simulate — a customer message on a demo channel. */
export const POST = withApi<ChannelParams>(async (req, { params }) => {
  if (!isSimulatorEnabled()) throw notFound();
  const { sellerId } = await requireSeller(req);
  const type = await channelTypeParam(params);
  const body = await parseBody(req, simulateSchema);
  return ok(await simulateInbound(sellerId, type, body), { status: 201, message: "Customer message received" });
});
