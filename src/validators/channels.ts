import { z } from "zod";

import { CHANNEL_TYPES, type ChannelType } from "@/constants/channels";

export const channelTypeSchema = z.enum(CHANNEL_TYPES, { error: "Unknown channel" });

const metaId = (label: string) =>
  z
    .string({ error: `Enter the ${label}` })
    .trim()
    .min(1, `Enter the ${label}`)
    .regex(/^\d{5,30}$/, `The ${label} is a long number (digits only)`);

const accessToken = z
  .string({ error: "Paste the access token" })
  .trim()
  .min(20, "This doesn't look like a full access token")
  .max(2000, "This access token is too long")
  .regex(/^\S+$/, "The access token can't contain spaces");

export const demoConnectSchema = z.object({ mode: z.literal("demo") });

export const whatsappConnectSchema = z.object({
  mode: z.literal("meta"),
  accountId: metaId("phone number ID"),
  businessAccountId: metaId("WhatsApp Business Account ID"),
  accessToken,
});

export const instagramConnectSchema = z.object({
  mode: z.literal("meta"),
  accountId: metaId("Instagram account ID"),
  accessToken,
});

export function connectSchemaFor(type: ChannelType) {
  return z.discriminatedUnion("mode", [demoConnectSchema, type === "whatsapp" ? whatsappConnectSchema : instagramConnectSchema], {
    error: "Choose demo mode or enter your account details",
  });
}

export type ConnectInput = z.infer<typeof demoConnectSchema> | z.infer<typeof whatsappConnectSchema> | z.infer<typeof instagramConnectSchema>;

export const agentToggleSchema = z.object({ agentEnabled: z.boolean({ error: "Choose on or off" }) });

export const testMessageSchema = z.object({
  to: z.string({ error: "Enter who to send it to" }).trim().min(1, "Enter who to send it to").max(64, "Too long"),
});

export const SIMULATE_KINDS = ["text", "location", "image", "voice"] as const;

export const simulateSchema = z
  .object({
    from: z.string({ error: "Enter the customer's number" }).trim().min(1, "Enter the customer's number").max(64, "Too long"),
    name: z.string().trim().max(80, "Name is too long").optional().nullable(),
    kind: z.enum(SIMULATE_KINDS).default("text"),
    text: z.string().trim().max(4000, "Message is too long").optional().nullable(),
  })
  .refine((v) => v.kind !== "text" || Boolean(v.text), { message: "Type the customer's message", path: ["text"] });

export type SimulateInput = z.infer<typeof simulateSchema>;
