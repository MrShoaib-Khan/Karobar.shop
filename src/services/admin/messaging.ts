/** Sends admin messages to sellers by SMS and/or email. Never throws for one failed channel. */
import { sendSms } from "@/lib/sms";

import { sendEmail } from "@/lib/email";

export type DeliveryStatus = "sent" | "failed" | "skipped";
export interface Delivery {
  sms: DeliveryStatus;
  email: DeliveryStatus;
  /** Why a channel failed (plain language). */
  errors: string[];
}

export async function deliver(
  to: { phone?: string | null; email?: string | null },
  message: { subject: string; text: string },
  channels: { sms: boolean; email: boolean }
): Promise<Delivery> {
  const out: Delivery = { sms: "skipped", email: "skipped", errors: [] };
  if (channels.sms && to.phone) {
    try {
      await sendSms(to.phone, message.text);
      out.sms = "sent";
    } catch (error) {
      out.sms = "failed";
      out.errors.push(`SMS: ${(error as Error).message}`);
    }
  }
  if (channels.email && to.email) {
    try {
      await sendEmail({ to: to.email, subject: message.subject, text: message.text });
      out.email = "sent";
    } catch (error) {
      out.email = "failed";
      out.errors.push(`Email: ${(error as Error).message}`);
    }
  }
  return out;
}

/** `https://wa.me/923001234567?text=…` for a share button (no phone → WhatsApp's contact picker). */
export function whatsappLink(phone: string | null | undefined, text: string): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
