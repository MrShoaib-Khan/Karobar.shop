/**
 * Landing-page contact form ("Custom pricing — talk to us", PLAN D7).
 *
 * `submitContact()` validates the form, drops bot submissions caught by the honeypot (they get a
 * normal-looking success so bots don't learn), rate-limits per IP and per phone, stores a `Lead`
 * and tells the founders: an in-app notification for every admin account, plus SMS / email when
 * `ADMIN_NOTIFY_PHONE` / `ADMIN_NOTIFY_EMAIL` are set (console provider in development).
 */
import { Schema, type Types } from "mongoose";
import { z } from "zod";

import { connectDB } from "@/lib/db";
import { formatPhone, normalizePhone } from "@/lib/phone";
import { enforceRateLimit } from "@/lib/rate-limit";
import { Notification } from "@/models/Notification";
import { defineModel, type Timestamps } from "@/models/shared";
import { User } from "@/models/User";

import { notifyAdmins } from "./notify";

export const CONTACT_LIMITS = {
  perIp: { limit: 5, windowSeconds: 60 * 60 },
  perPhone: { limit: 3, windowSeconds: 24 * 60 * 60 },
} as const;

/** Name of the hidden field bots fill in. Real people never see it. */
export const HONEYPOT_FIELD = "website";

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} is too long (max ${max} characters)`)
    .optional()
    .transform((v) => (v ? v : undefined));

export const contactSchema = z.object({
  name: z.string({ error: "Please tell us your name" }).trim().min(2, "Please tell us your name").max(80, "Name is too long"),
  phone: z
    .string({ error: "Enter your WhatsApp or phone number" })
    .trim()
    .min(1, "Enter your WhatsApp or phone number")
    .transform((value, ctx) => {
      const e164 = normalizePhone(value);
      if (!e164) {
        ctx.addIssue({ code: "custom", message: "Enter a valid number, e.g. 0300 1234567" });
        return z.NEVER;
      }
      return e164;
    }),
  businessName: optionalText(120, "Business name"),
  city: optionalText(80, "City"),
  message: optionalText(1000, "Message"),
  /** Honeypot: must stay empty. */
  [HONEYPOT_FIELD]: z.string().max(500).optional(),
});
export type ContactInput = z.input<typeof contactSchema>;

// ---------------------------------------------------------------------------
// Lead model (collection `leads`)
// ---------------------------------------------------------------------------

export const LEAD_STATUSES = ["new", "contacted", "won", "lost"] as const;

export interface ILead extends Timestamps {
  _id: Types.ObjectId;
  name: string;
  /** E.164 */
  phone: string;
  businessName?: string | null;
  city?: string | null;
  message?: string | null;
  source: string;
  status: (typeof LEAD_STATUSES)[number];
  ip?: string | null;
  userAgent?: string | null;
  notifiedAt?: Date | null;
}

const leadSchema = new Schema<ILead>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, required: true, trim: true },
    businessName: { type: String, trim: true, default: null },
    city: { type: String, trim: true, default: null },
    message: { type: String, trim: true, default: null, maxlength: 1000 },
    source: { type: String, default: "landing" },
    status: { type: String, enum: LEAD_STATUSES, default: "new" },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null, maxlength: 300 },
    notifiedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false, collection: "leads" }
);
leadSchema.index({ createdAt: -1 });
leadSchema.index({ status: 1, createdAt: -1 });

export const Lead = defineModel<ILead>("Lead", leadSchema);

// ---------------------------------------------------------------------------

export interface ContactResult {
  received: true;
  /** Lead id; null when the honeypot caught a bot. */
  leadId: string | null;
}

export async function submitContact(raw: unknown, meta: { ip?: string | null; userAgent?: string | null; source?: string } = {}): Promise<ContactResult> {
  const data = contactSchema.parse(raw);
  await connectDB();
  const ip = meta.ip || "unknown";
  await enforceRateLimit(`contact:ip:${ip}`, CONTACT_LIMITS.perIp.limit, CONTACT_LIMITS.perIp.windowSeconds, "Thanks! We already have your message. We'll get back to you soon.");

  // A filled honeypot means a bot: pretend it worked, store nothing, notify nobody.
  if (data[HONEYPOT_FIELD]?.trim()) return { received: true, leadId: null };

  await enforceRateLimit(`contact:phone:${data.phone}`, CONTACT_LIMITS.perPhone.limit, CONTACT_LIMITS.perPhone.windowSeconds, "Thanks! We already have your message. We'll get back to you soon.");

  const lead = await Lead.create({
    name: data.name,
    phone: data.phone,
    businessName: data.businessName ?? null,
    city: data.city ?? null,
    message: data.message ?? null,
    source: meta.source ?? "landing",
    ip: meta.ip ?? null,
    userAgent: meta.userAgent?.slice(0, 300) ?? null,
  });

  const who = `${data.name}${data.businessName ? ` (${data.businessName})` : ""}`;
  const summary = `${who} · ${formatPhone(data.phone)}${data.city ? ` · ${data.city}` : ""}`;

  const admins = await User.find({ role: "admin", isActive: { $ne: false } }, { _id: 1 }).lean();
  if (admins.length) {
    await Notification.insertMany(
      admins.map((a) => ({
        sellerId: a._id,
        type: "system",
        severity: "info",
        title: `New pricing enquiry — ${who}`.slice(0, 200),
        body: [summary, data.message].filter(Boolean).join("\n").slice(0, 2000),
        link: null,
        data: { leadId: lead._id.toString(), kind: "lead" },
        dedupeKey: `lead:${lead._id.toString()}`,
      }))
    );
  }

  const sent = await notifyAdmins({
    subject: `New Karobar.shop enquiry: ${who}`,
    text: [`New enquiry from the website.`, ``, `Name: ${data.name}`, `Phone/WhatsApp: ${formatPhone(data.phone)}`, data.businessName ? `Business: ${data.businessName}` : null, data.city ? `City: ${data.city}` : null, data.message ? `Message: ${data.message}` : null]
      .filter((l) => l !== null)
      .join("\n"),
    sms: `Karobar lead: ${summary}`.slice(0, 300),
  });
  if (sent) await Lead.updateOne({ _id: lead._id }, { $set: { notifiedAt: new Date() } });

  return { received: true, leadId: lead._id.toString() };
}
