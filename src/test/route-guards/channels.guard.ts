import { expect } from "vitest";

import { Conversation } from "@/models/Conversation";
import { Message } from "@/models/Message";
import { createChannel } from "@/test/channels-fixtures";

import { defineGuards } from "./registry";

/** Stored (encrypted) on the owner's WhatsApp channel; no GET may ever return it. */
export const CHANNEL_TOKEN_PLAINTEXT = "EAAGuardTestSecretToken1234567890";

export default defineGuards({
  prefixes: ["conversations", "channels"],
  async setup(sellerId) {
    await createChannel(sellerId, { type: "whatsapp", provider: "meta", accessToken: CHANNEL_TOKEN_PLAINTEXT });
    await createChannel(sellerId, { type: "instagram", provider: "meta", accessToken: `${CHANNEL_TOKEN_PLAINTEXT}-ig` });
    const conversation = await Conversation.create({ sellerId, channelType: "whatsapp", customerHandle: "+923001112233", lastInboundAt: new Date() });
    const message = await Message.create({
      sellerId,
      conversationId: conversation._id,
      direction: "outbound",
      sender: "seller",
      text: "Owner's message",
      status: "failed",
    });
    return {
      // `channels/[type]` routes are scoped by the session, not by an id (see notIdRoutes); the GET is still leak-checked.
      channels: { params: { type: "whatsapp" } },
      conversations: {
        params: { id: conversation._id.toString(), messageId: message._id.toString() },
        async verifyUnchanged() {
          expect(await Conversation.findById(conversation._id).lean()).toMatchObject({ handoff: false, status: "open" });
          expect(await Message.countDocuments({ conversationId: conversation._id })).toBe(1);
          expect(await Message.findById(message._id).lean()).toMatchObject({ status: "failed", attempts: 0 });
        },
      },
    };
  },
  bodies: {
    "conversations/[id]": { GET: () => ({}), PATCH: () => ({ body: { handoff: true } }) },
    "conversations/[id]/messages": { GET: () => ({}), POST: () => ({ body: { text: "hi from intruder" } }) },
    "conversations/[id]/messages/[messageId]/retry": { POST: () => ({}) },
    "conversations/[id]/read": { POST: () => ({}) },
  },
  notIdRoutes: {
    "channels/[type]": "[type] is whatsapp|instagram, scoped to the caller's own channel",
    "channels/[type]/connect": "same",
    "channels/[type]/simulate": "same",
    "channels/[type]/test": "same",
    "channels/[type]/test-message": "same",
  },
});
