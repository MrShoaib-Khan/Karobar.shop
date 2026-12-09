import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getConversationDetail, updateConversation } from "@/services/conversations";
import { conversationPatchSchema } from "@/validators/conversations";

type Params = { id: string };

/** GET /api/conversations/:id → conversation, channel state, 24h window, customer, orders */
export const GET = withApi<Params>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getConversationDetail(sellerId, (await params).id));
});

/** PATCH /api/conversations/:id { handoff?, status? } — take over / hand back to AI / close */
export const PATCH = withApi<Params>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const body = await parseBody(req, conversationPatchSchema);
  const message = body.handoff === true ? "You're handling this chat" : body.handoff === false ? "Handed back to the AI agent" : "Saved";
  return ok(await updateConversation(sellerId, (await params).id, body), { message });
});
