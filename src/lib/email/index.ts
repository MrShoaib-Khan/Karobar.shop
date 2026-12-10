/**
 * The one email sender (PLAN D3). Every email — seller notifications and digests, admin messages
 * and invites, new-lead alerts to the founders — goes through `sendEmail()`.
 *
 * Provider (`EMAIL_PROVIDER`):
 * - `resend`: `POST https://api.resend.com/emails` with `RESEND_API_KEY` (plain `fetch`, no SDK).
 *   Sender: `EMAIL_FROM` (default "Karobar.shop <onboarding@resend.dev>", Resend's test sender,
 *   which only delivers to the Resend account owner — set a verified domain in production).
 * - `console`: logs a one-line summary (quiet in tests) and keeps the message in an in-memory
 *   outbox (`emailOutbox()`) for tests and dev tools. Never use it in production.
 * - empty (default): `resend` when `RESEND_API_KEY` is set; otherwise `console` outside
 *   production and **not configured** in production (sending throws `NOT_CONFIGURED`).
 *
 * Errors throw `EmailError` (`code`: INVALID_RECIPIENT · NOT_CONFIGURED · EMAIL_FAILED) with a
 * plain-language message; callers that must not fail (notifications, lead alerts) catch it.
 */

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Overrides EMAIL_FROM. */
  from?: string;
  /** Resend tags, e.g. [{ name: "type", value: "new_order" }]. */
  tags?: { name: string; value: string }[];
}

export interface EmailResult {
  provider: "resend" | "console";
  id: string | null;
}

export type EmailErrorCode = "INVALID_RECIPIENT" | "NOT_CONFIGURED" | "EMAIL_FAILED";

export class EmailError extends Error {
  readonly status: number | null;
  readonly code: EmailErrorCode;
  constructor(message: string, status: number | null = null, code: EmailErrorCode = "EMAIL_FAILED") {
    super(message);
    this.name = "EmailError";
    this.status = status;
    this.code = code;
  }
}

export const RESEND_ENDPOINT = "https://api.resend.com/emails";
const DEFAULT_FROM = "Karobar.shop <onboarding@resend.dev>";
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export interface OutboxEmail extends EmailMessage {
  at: Date;
}

const outbox: OutboxEmail[] = [];

/** Emails "sent" by the console provider in this process (newest last). */
export function emailOutbox(): readonly OutboxEmail[] {
  return outbox;
}

export function clearEmailOutbox(): void {
  outbox.length = 0;
}

/** The provider `sendEmail()` will use right now; `null` = not configured (production without a key). */
export function emailProvider(): EmailResult["provider"] | null {
  const wanted = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
  const hasKey = Boolean(process.env.RESEND_API_KEY?.trim());
  if (wanted === "resend") return hasKey ? "resend" : null;
  if (wanted === "console" || wanted === "mock") return "console";
  if (hasKey) return "resend";
  return process.env.NODE_ENV === "production" ? null : "console";
}

/** True when emails really leave the building (or are printed in development). */
export function emailConfigured(): boolean {
  return emailProvider() !== null;
}

export function isValidEmail(value: unknown): value is string {
  return typeof value === "string" && value.length <= 254 && EMAIL_RE.test(value);
}

async function sendWithResend(key: string, msg: EmailMessage): Promise<EmailResult> {
  let res: Response;
  try {
    res = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: msg.from ?? (process.env.EMAIL_FROM?.trim() || DEFAULT_FROM),
        to: [msg.to],
        subject: msg.subject,
        text: msg.text,
        ...(msg.html ? { html: msg.html } : {}),
        ...(msg.tags?.length ? { tags: msg.tags } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new EmailError(`We couldn't reach the email service (${error instanceof Error ? error.message : String(error)}). Please try again.`);
  }
  const body = (await res.json().catch(() => null)) as { id?: string; message?: string } | null;
  if (!res.ok) throw new EmailError(body?.message ? `Email not sent: ${body.message}` : `Email not sent (HTTP ${res.status}). Please try again.`, res.status);
  return { provider: "resend", id: body?.id ?? null };
}

export async function sendEmail(msg: EmailMessage): Promise<EmailResult> {
  if (!isValidEmail(msg.to)) throw new EmailError("That email address doesn't look right.", null, "INVALID_RECIPIENT");
  const subject = msg.subject.replace(/[\r\n]+/g, " ").slice(0, 200);
  const clean = { ...msg, subject };
  const provider = emailProvider();
  if (provider === null) throw new EmailError("Email isn't set up yet.", null, "NOT_CONFIGURED");
  if (provider === "resend") return sendWithResend(process.env.RESEND_API_KEY!.trim(), clean);

  outbox.push({ ...clean, at: new Date() });
  if (outbox.length > 100) outbox.shift();
  if (process.env.NODE_ENV !== "test") console.info(`[email:console] to ${clean.to}: ${subject}`);
  return { provider: "console", id: null };
}
