import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { sendTestMessage } from "@/services/channels";
import { toMessageDTO } from "@/services/conversations";
import { testMessageSchema } from "@/validators/channels";

import { channelTypeParam, type ChannelParams } from "../../params";

/** POST /api/channels/:type/test-message { to } → { message, conversationId } */
export const POST = withApi<ChannelParams>(async (req, { params }) => {
  const { sellerId, userId } = await requireSeller(req);
  const type = await channelTypeParam(params);
  const { to } = await parseBody(req, testMessageSchema);
  const { message, conversationId } = await sendTestMessage(sellerId, userId, type, to);
  return ok({ message: toMessageDTO(message), conversationId }, { message: message.status === "failed" ? "The test message failed" : "Test message sent" });
});
