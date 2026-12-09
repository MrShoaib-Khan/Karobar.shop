import { Types } from "mongoose";

import { connectDB } from "@/lib/db";
import { AgentSettings, type IAgentSettings } from "@/models/AgentSettings";
import { agentSettingsUpdateSchema, type AgentSettingsUpdateInput } from "@/validators/agent";

type Oid = Types.ObjectId | string;
const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);

/** The seller's agent settings, created with defaults on first use. */
export async function getAgentSettings(sellerId: Oid): Promise<IAgentSettings> {
  await connectDB();
  const filter = { sellerId: oid(sellerId) };
  const found = await AgentSettings.findOne(filter).lean<IAgentSettings>();
  if (found) return found;
  try {
    const created = await AgentSettings.findOneAndUpdate(filter, { $setOnInsert: filter }, { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }).lean<IAgentSettings>();
    if (created) return created;
  } catch (error) {
    // Two first requests at once: the other one created it.
    if (!(typeof error === "object" && error && (error as { code?: number }).code === 11000)) throw error;
  }
  const again = await AgentSettings.findOne(filter).lean<IAgentSettings>();
  if (!again) throw new Error("Agent settings could not be created");
  return again;
}

export function toAgentSettingsDTO(s: IAgentSettings) {
  return {
    enabled: s.enabled,
    agentName: s.agentName,
    tone: s.tone,
    language: s.language,
    greetingMessage: s.greetingMessage,
    closedMessage: s.closedMessage,
    handoffMessage: s.handoffMessage,
    handoffKeywords: s.handoffKeywords ?? [],
    canCreateOrders: s.canCreateOrders,
    confirmBeforeOrder: s.confirmBeforeOrder,
    faqs: (s.faqs ?? []).map((f) => ({ question: f.question, answer: f.answer })),
    instructions: s.instructions ?? "",
    spamLimits: { perMinute: s.spamLimits?.perMinute, perDay: s.spamLimits?.perDay },
    updatedAt: s.updatedAt ? new Date(s.updatedAt).toISOString() : null,
  };
}

export type AgentSettingsDTO = ReturnType<typeof toAgentSettingsDTO>;

export async function updateAgentSettings(sellerId: Oid, raw: AgentSettingsUpdateInput): Promise<AgentSettingsDTO> {
  const input = agentSettingsUpdateSchema.parse(raw);
  await getAgentSettings(sellerId);
  const set: Record<string, unknown> = {};
  const unset: Record<string, ""> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    if (key === "instructions" && value === "") unset.instructions = "";
    else set[key] = value;
  }
  const update: Record<string, unknown> = {};
  if (Object.keys(set).length) update.$set = set;
  if (Object.keys(unset).length) update.$unset = unset;
  const saved = await AgentSettings.findOneAndUpdate({ sellerId: oid(sellerId) }, update, { returnDocument: "after", runValidators: true }).lean<IAgentSettings>();
  return toAgentSettingsDTO(saved!);
}
