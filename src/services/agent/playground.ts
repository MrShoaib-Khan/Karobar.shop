/**
 * Settings-page playground: runs the real engine on a sandbox chat. Nothing is written to the
 * Conversation / Message collections (the chat lives in the page and is sent back each time), and
 * orders are checked by the real order service inside a transaction that is rolled back.
 */
import { randomUUID } from "node:crypto";

import { Types } from "mongoose";

import { enforceRateLimit } from "@/lib/rate-limit";
import { runAgentTurn } from "@/lib/agent/core";
import type { InboundMessage } from "@/lib/agent/engine";
import { memoryConversationStore, type AgentState, type ConversationSnapshot } from "@/lib/agent/store";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { playgroundSchema, type PlaygroundInput } from "@/validators/agent";

/** Sandbox chats per seller per minute (each may call the AI provider). */
export const PLAYGROUND_PER_MINUTE = 30;

export async function runPlayground(sellerId: Types.ObjectId | string, raw: PlaygroundInput) {
  const input = playgroundSchema.parse(raw);
  const seller = typeof sellerId === "string" ? new Types.ObjectId(sellerId) : sellerId;
  await enforceRateLimit(`agent:playground:${seller.toString()}`, PLAYGROUND_PER_MINUTE, 60, "Slow down a little — try again in a minute.");
  await connectDB();

  const user = await User.findById(seller, { phoneNumber: 1, fullName: 1 }).lean();
  // On WhatsApp the test customer chats from the seller's own number.
  const customerHandle = input.channelType === "whatsapp" ? user?.phoneNumber ?? "+923000000000" : `playground-${seller.toString()}`;

  const snapshot: ConversationSnapshot = {
    id: null,
    language: input.state.language ?? null,
    addressHint: input.state.addressHint ?? null,
    agentState: (input.state.agentState as AgentState | null | undefined) ?? {},
    customerId: null,
    orderIds: [],
  };
  const store = memoryConversationStore({ snapshot, history: input.history });

  const m = input.message;
  const message: InboundMessage =
    m.type === "text"
      ? { type: "text", text: m.text }
      : m.type === "audio"
        ? { type: "audio", mimeType: "audio/ogg" }
        : m.type === "image"
          ? { type: "image", caption: m.caption ?? null, mimeType: "image/jpeg" }
          : { type: "location", latitude: m.latitude, longitude: m.longitude, name: m.name ?? null, address: m.address ?? null };

  const result = await runAgentTurn({
    sellerId: seller,
    channelType: input.channelType,
    customerHandle,
    customerName: input.customerName || user?.fullName || null,
    message,
    store,
    turnId: randomUUID(),
    test: true,
    ignoreHours: input.ignoreHours,
  });

  return {
    replies: result.replies,
    handoff: result.handoff,
    handoffReason: result.handoffReason ?? null,
    meta: result.meta ?? {},
    state: { language: snapshot.language, addressHint: snapshot.addressHint, agentState: snapshot.agentState },
  };
}

export type PlaygroundResult = Awaited<ReturnType<typeof runPlayground>>;
