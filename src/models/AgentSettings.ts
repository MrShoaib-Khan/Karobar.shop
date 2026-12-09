import { Schema, type HydratedDocument, type Types } from "mongoose";

import { CUSTOMER_MESSAGES_PER_DAY, CUSTOMER_MESSAGES_PER_MINUTE } from "@/constants/channels";

import { defineModel, type Timestamps } from "./shared";

export const AGENT_TONES = ["friendly", "professional", "casual"] as const;
export type AgentTone = (typeof AGENT_TONES)[number];

export const AGENT_LANGUAGE_MODES = ["auto", "en", "ur", "roman_ur"] as const;
export type AgentLanguageMode = (typeof AGENT_LANGUAGE_MODES)[number];

export interface IAgentSettings extends Timestamps {
  _id: Types.ObjectId;
  /** One per seller. */
  sellerId: Types.ObjectId;
  enabled: boolean;
  /** Name the assistant introduces itself with. */
  agentName: string;
  tone: AgentTone;
  /** "auto" = reply in the customer's language. */
  language: AgentLanguageMode;
  greetingMessage: string;
  closedMessage: string;
  handoffMessage: string;
  /** Words that trigger a human handoff. */
  handoffKeywords: string[];
  /** The agent may create orders itself (otherwise it collects details and hands off). */
  canCreateOrders: boolean;
  /** Ask the customer to confirm a summary before placing the order. */
  confirmBeforeOrder: boolean;
  faqs: { question: string; answer: string }[];
  /** Extra seller instructions appended to the system prompt. */
  instructions?: string;
  spamLimits: { perMinute: number; perDay: number };
}

export type AgentSettingsDoc = HydratedDocument<IAgentSettings>;

const agentSettingsSchema = new Schema<IAgentSettings>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    enabled: { type: Boolean, default: true },
    agentName: { type: String, trim: true, maxlength: 40, default: "Karobar Assistant" },
    tone: { type: String, enum: AGENT_TONES, default: "friendly" },
    language: { type: String, enum: AGENT_LANGUAGE_MODES, default: "auto" },
    greetingMessage: { type: String, trim: true, maxlength: 1000, default: "Assalam o Alaikum! How can I help you today?" },
    closedMessage: { type: String, trim: true, maxlength: 1000, default: "We're closed right now. Leave your message and we'll reply when we open." },
    handoffMessage: { type: String, trim: true, maxlength: 1000, default: "I'm connecting you with our team. They'll reply shortly." },
    handoffKeywords: { type: [String], default: () => ["human", "agent", "complaint", "manager", "insaan"] },
    canCreateOrders: { type: Boolean, default: true },
    confirmBeforeOrder: { type: Boolean, default: true },
    faqs: {
      type: [new Schema({ question: { type: String, required: true, trim: true }, answer: { type: String, required: true, trim: true } }, { _id: false })],
      default: [],
    },
    instructions: { type: String, trim: true, maxlength: 4000 },
    spamLimits: {
      perMinute: { type: Number, default: CUSTOMER_MESSAGES_PER_MINUTE, min: 1 },
      perDay: { type: Number, default: CUSTOMER_MESSAGES_PER_DAY, min: 1 },
    },
  },
  { timestamps: true, versionKey: false }
);

agentSettingsSchema.index({ sellerId: 1 }, { unique: true });

const AgentSettings = defineModel<IAgentSettings>("AgentSettings", agentSettingsSchema);
export { AgentSettings };
export default AgentSettings;
