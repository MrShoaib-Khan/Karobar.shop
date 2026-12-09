import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getAiStatus } from "@/lib/ai/provider";
import { getAgentSettings, toAgentSettingsDTO, updateAgentSettings } from "@/services/agent";
import { agentSettingsUpdateSchema } from "@/validators/agent";

/** `GET /api/agent/settings` → `{ settings, ai: { provider, model, configured } }` */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok({ settings: toAgentSettingsDTO(await getAgentSettings(sellerId)), ai: getAiStatus() });
});

/** `PATCH /api/agent/settings` (any subset of fields) → `{ settings, ai }` */
export const PATCH = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const input = await parseBody(req, agentSettingsUpdateSchema);
  return ok({ settings: await updateAgentSettings(sellerId, input), ai: getAiStatus() }, { message: "Saved" });
});
