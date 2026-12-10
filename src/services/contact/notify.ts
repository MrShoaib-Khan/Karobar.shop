/**
 * Tells the founders about a new lead. Best effort: never throws (the lead is already stored and
 * shows in the admin notifications).
 *
 * - SMS to `ADMIN_NOTIFY_PHONE` through the SMS adapter (`src/lib/sms`, console in development).
 * - Email to `ADMIN_NOTIFY_EMAIL` through the shared email adapter (`src/lib/email`: Resend, or
 *   the console outbox outside production).
 * Every message is also kept in `adminOutbox()` (tests / dev tools).
 */
import { sendEmail } from "@/lib/email";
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

async function emailAdmins(to: string, subject: string, text: string): Promise<boolean> {
  try {
    await sendEmail({ to, subject, text, tags: [{ name: "type", value: "lead" }] });
    return true;
  } catch (error) {
    console.error("[contact] email to admin failed:", error instanceof Error ? error.message : error);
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
  if (email && (await emailAdmins(email, message.subject, message.text))) channels.push("email");
  if (!phone && !email && process.env.NODE_ENV === "development") {
    console.info(`[contact] new lead (set ADMIN_NOTIFY_PHONE / ADMIN_NOTIFY_EMAIL to be told): ${message.subject}`);
  }

  outbox.push({ ...message, channels });
  if (outbox.length > 50) outbox.shift();
  return channels.length > 0;
}
