/**
 * Email adapter (PLAN D3). `sendEmail({ to, subject, text, html })` sends through:
 *
 * - `resend` when `RESEND_API_KEY` is set: `POST https://api.resend.com/emails` with a Bearer key
 *   (plain `fetch`, no SDK). Sender: `EMAIL_FROM` (default "Karobar.shop <onboarding@resend.dev>",
 *   Resend's test sender — set a verified domain in production).
 * - `console` otherwise: logs a one-line summary (quiet in tests) and keeps the message in an
 *   in-memory outbox (`emailOutbox()`) for tests and dev tools.
 *
 * Errors throw `EmailError`; callers that must not fail (notifications) catch it.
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

export class EmailError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "EmailError";
    this.status = status;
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

export function emailProvider(): EmailResult["provider"] {
  return process.env.RESEND_API_KEY?.trim() ? "resend" : "console";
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
    throw new EmailError(`Email service unreachable: ${error instanceof Error ? error.message : String(error)}`);
  }
  const body = (await res.json().catch(() => null)) as { id?: string; message?: string } | null;
  if (!res.ok) throw new EmailError(body?.message ? `Email not sent: ${body.message}` : `Email not sent (HTTP ${res.status})`, res.status);
  return { provider: "resend", id: body?.id ?? null };
}

export async function sendEmail(msg: EmailMessage): Promise<EmailResult> {
  if (!isValidEmail(msg.to)) throw new EmailError("Invalid recipient address");
  const subject = msg.subject.replace(/[\r\n]+/g, " ").slice(0, 200);
  const clean = { ...msg, subject };
  const key = process.env.RESEND_API_KEY?.trim();
  if (key) return sendWithResend(key, clean);

  outbox.push({ ...clean, at: new Date() });
  if (outbox.length > 100) outbox.shift();
  if (process.env.NODE_ENV !== "test") console.info(`[email:console] to ${clean.to}: ${subject}`);
  return { provider: "console", id: null };
}
