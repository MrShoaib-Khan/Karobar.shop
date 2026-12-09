/**
 * Minimal Meta Graph API client (fetch). All request/response details that depend on Meta's
 * documentation live here and in the per-channel adapters, so they can be fixed in one place.
 */
import { graphVersion } from "./config";
import { ChannelSendError } from "./types";

export const GRAPH_HOST = "https://graph.facebook.com";

interface GraphErrorBody {
  error?: { message?: string; type?: string; code?: number; error_subcode?: number; error_data?: { details?: string } };
}

/** Graph error codes we treat specially (from Meta's Graph API and WhatsApp Cloud API error-code docs). */
const AUTH_CODES = new Set([190, 102, 10, 200, 3]);
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80002, 80006, 80007, 130429, 131048, 131056]);
const TEMPORARY_CODES = new Set([1, 2, 131000, 131016, 133004]);
/** WhatsApp "Re-engagement message": more than 24 hours since the customer last replied. */
export const WA_WINDOW_CLOSED_CODE = 131047;

/** Maps a Graph error response to a ChannelSendError. Isolated so unverified codes are easy to adjust. */
export function graphError(status: number, body: GraphErrorBody | null): ChannelSendError {
  const err = body?.error;
  const code = typeof err?.code === "number" ? err.code : null;
  const details = err?.error_data?.details;
  const message = [err?.message, details].filter(Boolean).join(" — ") || `Meta returned HTTP ${status}`;
  const codeLabel = code != null ? `META_${code}` : `HTTP_${status}`;

  if (code === WA_WINDOW_CLOSED_CODE) {
    return new ChannelSendError("More than 24 hours since the customer's last message. Only template messages can be sent now.", { code: "WINDOW_CLOSED" });
  }
  if ((code != null && AUTH_CODES.has(code)) || status === 401) {
    return new ChannelSendError(`Meta rejected the access token: ${message}`, { code: codeLabel, authError: true });
  }
  if ((code != null && RATE_LIMIT_CODES.has(code)) || status === 429) {
    return new ChannelSendError(`Meta rate limit reached: ${message}`, { code: codeLabel, retryable: true, retryAfterSeconds: 60 });
  }
  if ((code != null && TEMPORARY_CODES.has(code)) || status >= 500) {
    return new ChannelSendError(message, { code: codeLabel, retryable: true });
  }
  return new ChannelSendError(message, { code: codeLabel });
}

export interface GraphRequest {
  method?: "GET" | "POST";
  /** Path after the version, e.g. `/12345/messages`. */
  path: string;
  accessToken: string | null;
  query?: Record<string, string>;
  body?: unknown;
  host?: string;
}

/** Calls the Graph API with a Bearer token and returns the parsed JSON, or throws ChannelSendError. */
export async function graphFetch<T>(req: GraphRequest): Promise<T> {
  if (!req.accessToken) throw new ChannelSendError("This channel has no access token. Reconnect it.", { code: "NO_TOKEN", authError: true });
  const url = new URL(`${req.host ?? GRAPH_HOST}/${graphVersion()}${req.path}`);
  for (const [k, v] of Object.entries(req.query ?? {})) url.searchParams.set(k, v);

  let res: Response;
  try {
    res = await fetch(url, {
      method: req.method ?? (req.body === undefined ? "GET" : "POST"),
      headers: {
        Authorization: `Bearer ${req.accessToken}`,
        ...(req.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ChannelSendError(`Could not reach Meta (${reason})`, { code: "NETWORK", retryable: true });
  }

  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok || (json && typeof json === "object" && "error" in json)) {
    throw graphError(res.status, json as GraphErrorBody | null);
  }
  return json as T;
}
