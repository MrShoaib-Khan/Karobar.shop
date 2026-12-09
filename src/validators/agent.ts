import { z } from "zod";

import { CHANNEL_TYPES, CONVERSATION_LANGUAGES } from "@/constants/channels";
import type { AgentLanguageMode, AgentTone } from "@/models/AgentSettings";

/** Same values as the AgentSettings model (kept here so client code doesn't import mongoose). */
export const AGENT_TONES = ["friendly", "professional", "casual"] as const satisfies readonly AgentTone[];
export const AGENT_LANGUAGE_MODES = ["auto", "en", "ur", "roman_ur"] as const satisfies readonly AgentLanguageMode[];

const message = (label: string) =>
  z
    .string({ error: `Write the ${label}` })
    .trim()
    .min(1, `Write the ${label}`)
    .max(1000, `The ${label} is too long (max 1000 characters)`);

export const AGENT_LIMITS = {
  keywords: 30,
  faqs: 30,
  perMinute: { min: 1, max: 120 },
  perDay: { min: 10, max: 5000 },
} as const;

export const agentFaqSchema = z.object({
  question: z.string({ error: "Write the question" }).trim().min(2, "Write the question").max(300, "Question is too long (max 300 characters)"),
  answer: z.string({ error: "Write the answer" }).trim().min(1, "Write the answer").max(1000, "Answer is too long (max 1000 characters)"),
});

/** PATCH /api/agent/settings — every field optional, at least one required. */
export const agentSettingsUpdateSchema = z
  .object({
    enabled: z.boolean(),
    agentName: z.string({ error: "Give your assistant a name" }).trim().min(2, "Name must be at least 2 characters").max(40, "Name is too long (max 40 characters)"),
    tone: z.enum(AGENT_TONES, { error: "Choose a tone" }),
    language: z.enum(AGENT_LANGUAGE_MODES, { error: "Choose a language" }),
    greetingMessage: message("greeting"),
    closedMessage: message("closed message"),
    handoffMessage: message("handoff message"),
    handoffKeywords: z
      .array(z.string().trim().toLowerCase().min(2, "Keywords need at least 2 letters").max(40, "Keyword is too long"))
      .max(AGENT_LIMITS.keywords, `At most ${AGENT_LIMITS.keywords} keywords`)
      .transform((list) => [...new Set(list)]),
    canCreateOrders: z.boolean(),
    confirmBeforeOrder: z.boolean(),
    faqs: z.array(agentFaqSchema).max(AGENT_LIMITS.faqs, `At most ${AGENT_LIMITS.faqs} questions`),
    instructions: z
      .string()
      .trim()
      .max(4000, "Instructions are too long (max 4000 characters)")
      .nullable()
      .transform((v) => v || ""),
    spamLimits: z
      .object({
        perMinute: z.coerce
          .number({ error: "Enter a number" })
          .int("Whole numbers only")
          .min(AGENT_LIMITS.perMinute.min, `At least ${AGENT_LIMITS.perMinute.min}`)
          .max(AGENT_LIMITS.perMinute.max, `At most ${AGENT_LIMITS.perMinute.max}`),
        perDay: z.coerce
          .number({ error: "Enter a number" })
          .int("Whole numbers only")
          .min(AGENT_LIMITS.perDay.min, `At least ${AGENT_LIMITS.perDay.min}`)
          .max(AGENT_LIMITS.perDay.max, `At most ${AGENT_LIMITS.perDay.max}`),
      })
      .refine((v) => v.perDay >= v.perMinute, { message: "The daily limit must be at least the per-minute limit", path: ["perDay"] }),
  })
  .partial()
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), "Nothing to update");
export type AgentSettingsUpdateInput = z.input<typeof agentSettingsUpdateSchema>;
export type AgentSettingsUpdate = z.output<typeof agentSettingsUpdateSchema>;

const historyItem = z.object({
  role: z.enum(["customer", "agent", "seller"]),
  text: z.string().max(4000),
});

export const playgroundMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string().trim().min(1, "Type a message").max(2000, "Message is too long") }),
  z.object({ type: z.literal("audio") }),
  z.object({ type: z.literal("image"), caption: z.string().trim().max(500).optional() }),
  z.object({
    type: z.literal("location"),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    name: z.string().trim().max(200).optional(),
    address: z.string().trim().max(300).optional(),
  }),
]);

/** POST /api/agent/playground — one customer message in a sandbox chat (state is kept by the page). */
export const playgroundSchema = z.object({
  channelType: z.enum(CHANNEL_TYPES).default("whatsapp"),
  customerName: z.string().trim().max(80).optional(),
  message: playgroundMessageSchema,
  history: z.array(historyItem).max(40).default([]),
  state: z
    .object({
      language: z.enum(CONVERSATION_LANGUAGES).nullable().optional(),
      addressHint: z
        .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), label: z.string().max(200).optional(), address: z.string().max(300).optional() })
        .nullable()
        .optional(),
      agentState: z.record(z.string(), z.unknown()).nullable().optional(),
    })
    .default({}),
  /** Treat the shop as open (to try ordering outside opening hours). */
  ignoreHours: z.boolean().optional().default(false),
});
export type PlaygroundInput = z.input<typeof playgroundSchema>;
export type PlaygroundRequest = z.output<typeof playgroundSchema>;

/** POST /api/agent/assistant — the seller's question about their store. */
export const assistantQuestionSchema = z.object({
  question: z.string({ error: "Type a question" }).trim().min(1, "Type a question").max(500, "Question is too long (max 500 characters)"),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000) }))
    .max(12)
    .default([]),
});
export type AssistantQuestionInput = z.input<typeof assistantQuestionSchema>;
