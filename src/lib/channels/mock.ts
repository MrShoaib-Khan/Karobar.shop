/**
 * Mock provider ("demo mode"): connects instantly and "sends" by recording the message as sent.
 * Inbound messages come from the dev-only simulator (POST /api/channels/:type/simulate).
 * A message containing "#fail" always fails with a retryable error (to demo giving up after the last
 * try); one containing "#flaky" fails on its first try only, so the retry (cron or "Retry") delivers it.
 */
import { randomUUID } from "node:crypto";

import type { ChannelType } from "@/constants/channels";

import { ChannelSendError, type ChannelAdapter } from "./types";

export const MOCK_FAIL_MARKER = "#fail";
export const MOCK_FLAKY_MARKER = "#flaky";

/** Recipient + text of "#flaky" messages that already failed once (per server process). */
const failedOnce = new Set<string>();

function mockSend(to: string, text: string) {
  const lower = text.toLowerCase();
  if (lower.includes(MOCK_FAIL_MARKER)) {
    throw new ChannelSendError("Demo mode: simulated network failure", { code: "MOCK_FAILURE", retryable: true });
  }
  if (lower.includes(MOCK_FLAKY_MARKER)) {
    const key = `${to}\n${text}`;
    if (!failedOnce.has(key)) {
      failedOnce.add(key);
      throw new ChannelSendError("Demo mode: simulated network failure (the retry will work)", { code: "MOCK_FAILURE", retryable: true });
    }
    failedOnce.delete(key);
  }
  return { externalId: `mock.${randomUUID()}` };
}

export function createMockAdapter(type: ChannelType): ChannelAdapter {
  return {
    type,
    provider: "mock",
    verifySignature: () => false,
    parseWebhook: () => [],
    sendText: async (_channel, to, text) => mockSend(to, text),
    sendTemplate: async (_channel, to, template) => mockSend(to, template.params.join(" ")),
    testConnection: async () => ({ displayName: null }),
  };
}
