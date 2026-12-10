import { CourierError } from "./types";

/** fetch with a timeout; returns parsed JSON (or text). Network errors / non-2xx → CourierError. */
export async function courierFetch(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<unknown> {
  const { timeoutMs = 15_000, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(url, { ...rest, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  } catch (error) {
    throw new CourierError("COURIER_ERROR", "Couldn't reach the courier. Please try again in a minute.", { cause: String(error) });
  }
  const text = await res.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* keep text */
  }
  if (!res.ok) throw new CourierError("COURIER_ERROR", `The courier answered with an error (${res.status}). Please try again.`, { status: res.status, body });
  return body;
}

export const asRecord = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
export const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
