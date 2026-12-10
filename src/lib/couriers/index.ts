/**
 * Courier registry. New bookings use the real client when its env keys are set (PostEx, Leopards),
 * otherwise the mock (PLAN D3). TCS, M&P and Trax have NOT_CONFIGURED adapters, so they always
 * book through the mock for now. Existing shipments keep the provider they were booked with.
 */
import type { Courier } from "@/constants/couriers";

import { createLeopardsAdapter, leopardsConfigFromEnv } from "./leopards";
import { createMockAdapter } from "./mock";
import { createNotConfiguredAdapter } from "./not-configured";
import { createPostExAdapter, postExConfigFromEnv } from "./postex";
import type { CourierAdapter, CourierEvent } from "./types";

export * from "./types";
export { mapStatusText, localPhone } from "./status";
export { MOCK_RAW_STATUS, nextMockStatus } from "./mock";

/** The real adapter for a courier (may be NOT_CONFIGURED). */
export function getRealAdapter(courier: Courier): CourierAdapter {
  if (courier === "postex") {
    const config = postExConfigFromEnv();
    if (config) return createPostExAdapter(config);
  }
  if (courier === "leopards") {
    const config = leopardsConfigFromEnv();
    if (config) return createLeopardsAdapter(config);
  }
  return createNotConfiguredAdapter(courier);
}

/** True when bookings for this courier go to the real courier. */
export function isCourierLive(courier: Courier): boolean {
  return getRealAdapter(courier).configured;
}

/**
 * Whether the test courier may stand in for couriers that aren't connected: always outside
 * production; in production only on a demo/staging server with ENABLE_MOCK_COURIER_ACTIONS=1.
 * On the live site sellers can only book connected couriers; the rest show "Coming soon".
 */
export function testCourierAllowed(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.ENABLE_MOCK_COURIER_ACTIONS === "1";
}

/** True when a new booking with this courier is allowed on this server. */
export function isCourierBookable(courier: Courier): boolean {
  return isCourierLive(courier) || testCourierAllowed();
}

/**
 * Adapter for a courier. With `provider` (an existing shipment's) returns that provider's adapter;
 * without, the real one when configured, else the mock.
 */
export function getCourierAdapter(courier: Courier, provider?: string | null): CourierAdapter {
  if (provider === "mock") return createMockAdapter(courier);
  const real = getRealAdapter(courier);
  // A shipment booked with the real courier must keep talking to it (NOT_CONFIGURED if keys were removed).
  if (provider) return real;
  return real.configured ? real : createMockAdapter(courier);
}

/**
 * Webhook secret for a courier: COURIER_WEBHOOK_SECRET_<COURIER> (e.g. _POSTEX, _MOCK), falling
 * back to COURIER_WEBHOOK_SECRET. Null → webhooks for that courier are disabled.
 */
export function courierWebhookSecret(courier: string): string | null {
  const own = process.env[`COURIER_WEBHOOK_SECRET_${courier.toUpperCase()}`]?.trim();
  return own || process.env.COURIER_WEBHOOK_SECRET?.trim() || null;
}

/**
 * Parses a webhook body for a courier: the real courier's format first, then the generic/mock
 * format (`{ trackingNumber, status, ... }`, used by the test courier and our own tooling).
 */
export function parseCourierWebhook(courier: Courier, body: unknown): CourierEvent[] {
  let events: CourierEvent[] = [];
  if (courier === "postex") events = createPostExAdapter({ token: "", baseUrl: "" }).parseWebhook(body);
  if (courier === "leopards") events = createLeopardsAdapter({ apiKey: "", apiPassword: "", baseUrl: "" }).parseWebhook(body);
  return events.length ? events : createMockAdapter(courier).parseWebhook(body);
}
