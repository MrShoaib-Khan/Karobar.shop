/**
 * Mock provider ("demo mode"): connects instantly and "sends" by recording the message as sent.
 * Inbound messages come from the dev-only simulator (POST /api/channels/:type/simulate).
 * A message containing "#fail" fails with a retryable error, to demo the retry flow.
 */
import { randomUUID } from "node:crypto";

import type { ChannelType } from "@/constants/channels";

import { ChannelSendError, type ChannelAdapter } from "./types";

export const MOCK_FAIL_MARKER = "#fail";

function mockSend(text: string) {
  if (text.toLowerCase().includes(MOCK_FAIL_MARKER)) {
    throw new ChannelSendError("Demo mode: simulated network failure", { code: "MOCK_FAILURE", retryable: true });
  }
  return { externalId: `mock.${randomUUID()}` };
}

export function createMockAdapter(type: ChannelType): ChannelAdapter {
  return {
    type,
    provider: "mock",
    verifySignature: () => false,
    parseWebhook: () => [],
    sendText: async (_channel, _to, text) => mockSend(text),
    sendTemplate: async (_channel, _to, template) => mockSend(template.params.join(" ")),
    testConnection: async () => ({ displayName: null }),
  };
}
