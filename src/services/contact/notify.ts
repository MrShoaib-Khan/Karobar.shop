/**
 * Tells the founders about a new lead. Best effort: never throws (the lead is already stored and
 * shows in the admin notifications).
 *
 * - SMS to `ADMIN_NOTIFY_PHONE` through the SMS adapter (`src/lib/sms`, console in development).
 * - Email to `ADMIN_NOTIFY_EMAIL` through Resend's HTTP API when `RESEND_API_KEY` is set
 *   (`EMAIL_FROM` is the sender); otherwise the email is printed to the console outside
 *   production. In tests it only lands in `adminOutbox()`.
 *
 * TODO(after 4A merge): switch the email part to the shared email adapter from Phase 4A.
 */
import { sendSms } from "@/lib/sms";

export interface AdminMessage {
  subject: string;
  text: string;
  sms: string;
}

const outbox: (AdminMessage & { channels: string[] })[] = [];
/** Messages "sent" in this process (tests / dev tools). */
export const adminOutbox = (): readonly (AdminMessage & { channels: string[] })[] => outbox;
export const clearAdminOutbox = () => void (outbox.length = 0);

async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) {
    if (process.env.NODE_ENV === "production") return false;
    if (process.env.NODE_ENV !== "test") console.info(`[email:console] to ${to}: ${subject}\n${text}`);
    return true;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM?.trim() || "Karobar.shop <onboarding@resend.dev>", to: [to], subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error(`[contact] email provider answered ${res.status}`);
    return res.ok;
  } catch (error) {
    console.error("[contact] email failed:", error instanceof Error ? error.message : error);
    return false;
  }
}

export async function notifyAdmins(message: AdminMessage): Promise<boolean> {
  const channels: string[] = [];
  const phone = process.env.ADMIN_NOTIFY_PHONE?.trim();
  const email = process.env.ADMIN_NOTIFY_EMAIL?.trim();

  if (phone) {
    try {
      await sendSms(phone, message.sms);
      channels.push("sms");
    } catch (error) {
      console.error("[contact] SMS to admin failed:", error instanceof Error ? error.message : error);
    }
  }
  if (email && (await sendEmail(email, message.subject, message.text))) channels.push("email");
  if (!phone && !email && process.env.NODE_ENV === "development") {
    console.info(`[contact] new lead (set ADMIN_NOTIFY_PHONE / ADMIN_NOTIFY_EMAIL to be told): ${message.subject}`);
  }

  outbox.push({ ...message, channels });
  if (outbox.length > 50) outbox.shift();
  return channels.length > 0;
}
