import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { runPlayground } from "@/services/agent";
import { playgroundSchema } from "@/validators/agent";

/**
 * `POST /api/agent/playground` `{ channelType, message, history, state, ignoreHours? }` →
 * `{ replies, handoff, handoffReason, meta, state }`. A sandbox chat: nothing reaches the inbox and
 * orders are checked but never saved.
 */
export const POST = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const input = await parseBody(req, playgroundSchema);
  return ok(await runPlayground(sellerId, input));
});
