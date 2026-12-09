/**
 * SMS adapter (PLAN D5). `sendSms(to, text)` sends through the configured provider:
 *
 * - `console` (default outside production): logs the message. In tests it stays quiet and
 *   records messages in an in-memory outbox (`smsOutbox()`).
 * - `http`: a generic HTTP gateway slot. `POST SMS_HTTP_URL` with JSON `{ to, text, from }`
 *   and `Authorization: SMS_HTTP_AUTH` (when set). Works with most Pakistani SMS gateways
 *   behind a tiny proxy, or any provider that accepts that shape.
 *
 * In production with no `SMS_PROVIDER` set, sending fails with `NOT_CONFIGURED` (503).
 */
import { HttpError } from "@/lib/api/errors";

export interface SmsResult {
  provider: string;
  /** Provider message id, when it returns one. */
  id?: string;
}

export interface SmsProvider {
  name: string;
  send(to: string, text: string): Promise<SmsResult>;
}

export interface OutboxMessage {
  to: string;
  text: string;
  at: Date;
}

const outbox: OutboxMessage[] = [];

/** Messages "sent" by the console provider in this process (newest last). For tests and dev tools. */
export function smsOutbox(): readonly OutboxMessage[] {
  return outbox;
}

export function clearSmsOutbox(): void {
  outbox.length = 0;
}

export const notConfigured = () =>
  new HttpError(503, "SMS codes aren't available right now. Please log in with email and password, or contact support.", {
    code: "NOT_CONFIGURED",
  });

const consoleProvider: SmsProvider = {
  name: "console",
  async send(to, text) {
    outbox.push({ to, text, at: new Date() });
    if (outbox.length > 100) outbox.shift();
    if (process.env.NODE_ENV !== "test") console.info(`[sms:console] to ${to}: ${text}`);
    return { provider: "console" };
  },
};

function httpProvider(): SmsProvider {
  const url = process.env.SMS_HTTP_URL;
  if (!url) throw notConfigured();
  return {
    name: "http",
    async send(to, text) {
      const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json" };
      if (process.env.SMS_HTTP_AUTH) headers.authorization = process.env.SMS_HTTP_AUTH;
      let res: Response;
      try {
        res = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify({ to, text, from: process.env.SMS_SENDER_ID || "Karobar" }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch (error) {
        console.error("[sms:http] request failed:", error);
        throw new HttpError(502, "We couldn't send the SMS. Please try again in a minute.", { code: "SMS_FAILED" });
      }
      if (!res.ok) {
        console.error(`[sms:http] gateway answered ${res.status}`);
        throw new HttpError(502, "We couldn't send the SMS. Please try again in a minute.", { code: "SMS_FAILED" });
      }
      const body = (await res.json().catch(() => null)) as { id?: unknown; messageId?: unknown } | null;
      const id = body?.id ?? body?.messageId;
      return { provider: "http", id: id == null ? undefined : String(id) };
    },
  };
}

/** The provider chosen by `SMS_PROVIDER` (throws NOT_CONFIGURED when none is usable). */
export function getSmsProvider(): SmsProvider {
  const name = (process.env.SMS_PROVIDER ?? "").trim().toLowerCase();
  if (!name) {
    if (process.env.NODE_ENV === "production") throw notConfigured();
    return consoleProvider;
  }
  if (name === "console" || name === "mock") return consoleProvider;
  if (name === "http") return httpProvider();
  throw notConfigured();
}

export async function sendSms(to: string, text: string): Promise<SmsResult> {
  return getSmsProvider().send(to, text);
}
