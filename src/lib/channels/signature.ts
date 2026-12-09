import { createHmac, timingSafeEqual } from "node:crypto";

import type { HeaderBag } from "./types";

export function headerValue(headers: HeaderBag, name: string): string | null {
  if (headers instanceof Headers) return headers.get(name);
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) return value ?? null;
  }
  return null;
}

/** `sha256=<hex>` HMAC of the raw body with the app secret (what Meta sends in X-Hub-Signature-256). */
export function signMetaPayload(rawBody: string | Uint8Array, appSecret: string): string {
  return `sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`;
}

/**
 * Meta signs every webhook POST with `X-Hub-Signature-256: sha256=<hex HMAC-SHA256 of the raw body,
 * keyed with the app secret>`. The check must run on the exact bytes received, before JSON parsing.
 * Missing header, missing secret or a mismatch → false.
 */
export function verifyMetaSignature(rawBody: string | Uint8Array, headers: HeaderBag, appSecret: string | null): boolean {
  if (!appSecret) return false;
  const received = headerValue(headers, "x-hub-signature-256")?.trim();
  if (!received || !/^sha256=[0-9a-fA-F]{64}$/.test(received)) return false;
  const expected = Buffer.from(signMetaPayload(rawBody, appSecret));
  const actual = Buffer.from(`sha256=${received.slice(7).toLowerCase()}`);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Meta's GET handshake: `hub.mode=subscribe` and a matching `hub.verify_token` → echo `hub.challenge`. */
export function verifyMetaWebhook(query: { mode: string | null; token: string | null; challenge: string | null }, verifyToken: string | null): string | null {
  if (!verifyToken || query.mode !== "subscribe" || !query.token || query.challenge == null) return null;
  const a = Buffer.from(query.token);
  const b = Buffer.from(verifyToken);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return query.challenge;
}
