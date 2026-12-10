/**
 * Minimal email sender for admin messages and invites.
 * - `console` (default outside production): logs; in tests it records to `emailOutbox()`.
 * - `resend`: RESEND_API_KEY + EMAIL_FROM (https://resend.com/docs/api-reference/emails/send-email).
 * In production without a provider, sending fails with NOT_CONFIGURED (503).
 */
import { HttpError } from "@/lib/api/errors";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

const outbox: (EmailMessage & { at: Date })[] = [];
export const emailOutbox = (): readonly (EmailMessage & { at: Date })[] => outbox;
export const clearEmailOutbox = () => {
  outbox.length = 0;
};

const notConfigured = () => new HttpError(503, "Email isn't set up yet. Copy the link and share it on WhatsApp instead.", { code: "NOT_CONFIGURED" });

export async function sendEmail(message: EmailMessage): Promise<{ provider: string; id?: string }> {
  const provider = (process.env.EMAIL_PROVIDER ?? (process.env.RESEND_API_KEY ? "resend" : "")).trim().toLowerCase();
  if (!provider || provider === "console" || provider === "mock") {
    if (!provider && process.env.NODE_ENV === "production") throw notConfigured();
    outbox.push({ ...message, at: new Date() });
    if (outbox.length > 100) outbox.shift();
    if (process.env.NODE_ENV !== "test") console.info(`[email:console] to ${message.to}: ${message.subject}\n${message.text}`);
    return { provider: "console" };
  }
  if (provider !== "resend" || !process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) throw notConfigured();
  let res: Response;
  try {
    res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [message.to], subject: message.subject, text: message.text }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new HttpError(502, "We couldn't send the email. Please try again.", { code: "EMAIL_FAILED" });
  }
  if (!res.ok) throw new HttpError(502, "We couldn't send the email. Please try again.", { code: "EMAIL_FAILED" });
  const body = (await res.json().catch(() => null)) as { id?: string } | null;
  return { provider: "resend", id: body?.id };
}
