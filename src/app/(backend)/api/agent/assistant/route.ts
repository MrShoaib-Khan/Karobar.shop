import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { askStoreAssistant } from "@/services/agent";
import { assistantQuestionSchema } from "@/validators/agent";

/** `POST /api/agent/assistant` `{ question, history? }` → `{ answer, meta }` (read-only, the seller's own data). */
export const POST = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const input = await parseBody(req, assistantQuestionSchema);
  return ok(await askStoreAssistant(sellerId, input));
});
