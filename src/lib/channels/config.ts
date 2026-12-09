/**
 * Channel configuration from the environment. Read lazily (never at import time).
 *
 * - META_APP_SECRET            — signs every Meta webhook (X-Hub-Signature-256).
 * - META_WEBHOOK_VERIFY_TOKEN  — echoed back during Meta's webhook verification (GET).
 * - META_GRAPH_VERSION         — Graph API version, default below.
 * - CHANNELS_SIMULATOR         — "0" turns the dev message simulator off outside production.
 *
 * When the Meta variables are missing, sellers can only connect in demo mode (mock provider).
 */
export const DEFAULT_GRAPH_VERSION = "v24.0";

export function graphVersion(): string {
  const v = process.env.META_GRAPH_VERSION?.trim();
  if (!v) return DEFAULT_GRAPH_VERSION;
  return v.startsWith("v") ? v : `v${v}`;
}

export function metaAppSecret(): string | null {
  return process.env.META_APP_SECRET?.trim() || null;
}

export function metaVerifyToken(): string | null {
  return process.env.META_WEBHOOK_VERIFY_TOKEN?.trim() || null;
}

/** Real WhatsApp/Instagram connections need both the app secret and the verify token. */
export function isMetaConfigured(): boolean {
  return Boolean(metaAppSecret() && metaVerifyToken());
}

/** The dev-only simulator that injects customer messages into demo channels. Never in production. */
export function isSimulatorEnabled(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  return process.env.CHANNELS_SIMULATOR !== "0";
}

/** Public base URL for webhook links shown to the seller. */
export function publicBaseUrl(fallbackOrigin?: string | null): string {
  const fromEnv = process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  return (fromEnv || fallbackOrigin || "http://localhost:3000").replace(/\/+$/, "");
}
