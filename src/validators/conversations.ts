import { z } from "zod";

import { CHANNEL_TYPES } from "@/constants/channels";

export const CONVERSATION_FILTERS = ["all", "attention", "unread"] as const;
export type ConversationFilter = (typeof CONVERSATION_FILTERS)[number];

const emptyToUndefined = (v: unknown) => (v === "" || v === "all" ? undefined : v);

export const conversationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).catch(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).catch(30).default(30),
  search: z.string().trim().max(100).optional(),
  channel: z.preprocess(emptyToUndefined, z.enum(CHANNEL_TYPES).optional()),
  filter: z.enum(CONVERSATION_FILTERS).catch("all").default("all"),
});
export type ConversationListQuery = z.infer<typeof conversationListQuerySchema>;

export const messagesQuerySchema = z.object({
  before: z.string().regex(/^[0-9a-fA-F]{24}$/).optional().catch(undefined),
  limit: z.coerce.number().int().min(1).max(200).catch(100).default(100),
});

export const templateInputSchema = z.object({
  name: z.string().trim().min(1, "Choose a template").max(512).regex(/^[a-z0-9_]+$/, "Template names use lowercase letters, numbers and _"),
  language: z.string().trim().min(2).max(15).default("en"),
  params: z.array(z.string().trim().max(1000)).max(20).default([]),
});

export const replySchema = z
  .object({
    text: z.string().trim().max(4000, "Message is too long (max 4000 characters)").optional(),
    template: templateInputSchema.optional(),
  })
  .refine((v) => Boolean(v.text) || Boolean(v.template), { message: "Type a message", path: ["text"] });
export type ReplyInput = z.infer<typeof replySchema>;

export const conversationPatchSchema = z
  .object({
    handoff: z.boolean().optional(),
    status: z.enum(["open", "closed"]).optional(),
  })
  .refine((v) => v.handoff !== undefined || v.status !== undefined, { message: "Nothing to change" });
export type ConversationPatch = z.infer<typeof conversationPatchSchema>;
