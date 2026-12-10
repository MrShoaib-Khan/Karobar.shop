/** Admin console & billing (Phase 4B) — shared by the API and the forms. */
import { z } from "zod";

import { LEAD_STATUSES } from "@/constants/leads";
import { PLAN_TYPES } from "@/constants/ledger";
import { normalizePhone } from "@/lib/phone";
import { isMethodOffered, METHOD_HIDDEN_MESSAGE } from "@/constants/payments";
import { BILLING_PAYMENT_METHODS } from "@/services/billing/labels";
import { PERIOD_KEY_RE } from "@/services/billing/period";

const PK_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-12-15" (Pakistan date) → a Date at the start, noon or last second of that day. */
export function pkDate(day: string, at: "start" | "noon" | "end" = "start"): Date {
  const [y, m, d] = day.split("-").map(Number);
  const offset = at === "start" ? 0 : at === "noon" ? 12 * 3600_000 : 86_400_000 - 1000;
  return new Date(Date.UTC(y, m - 1, d) - PK_OFFSET_MS + offset);
}

const dateField = (at: "start" | "noon" | "end", label = "Date") =>
  z
    .union([z.string().trim().regex(DAY_RE, `${label}: use the date picker`), z.literal(""), z.null()])
    .optional()
    .transform((v) => (v ? pkDate(v, at) : null));

const optionalText = (max: number, label = "This") =>
  z
    .string()
    .trim()
    .max(max, `${label} is too long (max ${max} characters)`)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

const rupees = (label: string, max = 10_000_000) =>
  z.number({ error: `${label}: enter a number` }).int(`${label}: whole rupees only`).min(0, `${label} can't be negative`).max(max, `${label} is too high`);

export const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");
export const periodKeySchema = z.string().regex(PERIOD_KEY_RE, "Choose a month");

export const planTermsSchema = z.object({
  planType: z.enum(PLAN_TYPES, { message: "Choose Free or Custom" }),
  commissionPercent: z.number({ error: "Commission: enter a number" }).min(0, "Commission can't be negative").max(50, "Commission is at most 50%").multipleOf(0.01, "Use at most 2 decimals"),
  monthlyFee: rupees("Monthly fee", 1_000_000),
  aiFeePerOrder: rupees("AI fee", 10_000),
  shippingMarkupPercent: z.number({ error: "Shipping markup: enter a number" }).min(0, "Markup can't be negative").max(100, "Markup is at most 100%").multipleOf(0.01, "Use at most 2 decimals"),
  freeOrdersPerMonth: z.number({ error: "Free orders: enter a number" }).int("Whole orders only").min(0).max(100_000),
  notes: optionalText(2000, "Notes"),
});
export type PlanTermsInput = z.output<typeof planTermsSchema>;

const contactPhone = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v, ctx) => {
    if (!v) return null;
    const n = normalizePhone(v);
    if (!n) {
      ctx.addIssue({ code: "custom", message: "Enter a valid phone number, e.g. 0300 1234567" });
      return z.NEVER;
    }
    return n;
  });

const contactEmail = z
  .union([z.email("Enter a valid email").trim().toLowerCase(), z.literal(""), z.null()])
  .optional()
  .transform((v) => v || null);

export const inviteCreateSchema = z
  .object({
    businessName: z.string().trim().min(2, "Business name is required").max(100),
    fullName: optionalText(80, "Name"),
    phone: contactPhone,
    email: contactEmail,
    message: optionalText(500, "Message"),
    plan: planTermsSchema,
    agreedAt: dateField("start", "Agreed date"),
    validUntil: dateField("end", "Valid until"),
    expiresInDays: z.number().int().min(1).max(60).default(14),
    send: z.object({ sms: z.boolean().default(true), email: z.boolean().default(true) }).default({ sms: true, email: true }),
    /** Sent from Admin → Leads: the lead moves to "contacted" (and "converted" when they sign up). */
    leadId: objectIdSchema.optional().nullable(),
  })
  .refine((v) => v.phone || v.email, { message: "Add a phone number or an email", path: ["phone"] });
export type InviteCreateInput = z.output<typeof inviteCreateSchema>;

export const inviteResendSchema = z.object({
  send: z.object({ sms: z.boolean().default(true), email: z.boolean().default(true) }).default({ sms: true, email: true }),
});

export const planChangeSchema = planTermsSchema.extend({
  applyNow: z.boolean().default(false),
  agreedAt: dateField("start", "Agreed date"),
  validUntil: dateField("end", "Valid until"),
  changeNote: optionalText(500, "Reason"),
});

export const chargeCreateSchema = z.object({
  sellerId: objectIdSchema,
  description: z.string().trim().min(2, "Say what the charge is for").max(200),
  amount: rupees("Amount").min(1, "Amount must be at least Rs 1"),
  dueDate: dateField("end", "Due date"),
  frequency: z.enum(["one_off", "monthly"]).default("one_off"),
  notes: optionalText(1000, "Notes"),
});

export const paymentMethodSchema = z.enum(BILLING_PAYMENT_METHODS, { message: "Choose how they paid" }).refine(isMethodOffered, METHOD_HIDDEN_MESSAGE);

export const chargePaySchema = z.object({
  method: paymentMethodSchema,
  reference: optionalText(100, "Reference"),
  paidAt: dateField("noon", "Paid on"),
});

export const reasonSchema = z.object({ reason: z.string().trim().min(3, "Write a short reason").max(500) });

export const invoiceIssueSchema = z.object({ sellerId: objectIdSchema, periodKey: periodKeySchema });
export const billingRunSchema = z.object({ periodKey: periodKeySchema });

export const invoicePaySchema = z.object({
  amount: rupees("Amount").min(1, "Amount must be at least Rs 1"),
  method: paymentMethodSchema,
  reference: optionalText(100, "Reference"),
  paidAt: dateField("noon", "Paid on"),
});

export const suspendSchema = z.object({ reason: z.string().trim().min(3, "Write a short reason (the seller doesn't see it)").max(500) });
export const deletionSchema = z.object({ confirmBusinessName: z.string().trim().min(1, "Type the business name to confirm") });

export const messageSchema = z
  .object({
    sms: z.boolean().default(true),
    email: z.boolean().default(false),
    subject: optionalText(120, "Subject"),
    text: z.string().trim().min(2, "Write a message").max(1000, "Keep it under 1000 characters"),
  })
  .refine((v) => v.sms || v.email, { message: "Choose SMS or email", path: ["sms"] });

export const noteSchema = z.object({ text: z.string().trim().min(1, "Write a note").max(2000) });

export const SELLER_STATUS_FILTERS = ["active", "suspended", "deletion_requested", "deleted"] as const;
export const sellersQuerySchema = z.object({
  plan: z.enum(PLAN_TYPES).optional(),
  status: z.enum(SELLER_STATUS_FILTERS).optional(),
  onboarding: z.enum(["done", "pending"]).optional(),
  overdue: z.enum(["1", "true"]).optional(),
  sort: z.enum(["recent", "gmv", "orders", "balance", "name"]).optional(),
});

export const activityQuerySchema = z.object({
  adminId: objectIdSchema.optional(),
  sellerId: objectIdSchema.optional(),
  action: z.string().trim().max(40).optional(),
});

export const INVOICE_FILTERS = ["open", "overdue", "paid", "void", "all"] as const;
export const invoicesQuerySchema = z.object({
  status: z.enum(INVOICE_FILTERS).optional(),
  sellerId: objectIdSchema.optional(),
  periodKey: periodKeySchema.optional(),
});

export const CHARGE_FILTERS = ["pending", "overdue", "paid", "waived", "cancelled", "repeating", "all"] as const;
export const chargesQuerySchema = z.object({
  status: z.enum(CHARGE_FILTERS).optional(),
  sellerId: objectIdSchema.optional(),
});

export const INVITE_FILTERS = ["pending", "accepted", "expired", "revoked", "all"] as const;
export const invitesQuerySchema = z.object({ status: z.enum(INVITE_FILTERS).optional() });

export const leadsQuerySchema = z.object({
  status: z.enum(["all", ...LEAD_STATUSES]).optional(),
});

export const leadUpdateSchema = z
  .object({
    status: z.enum(LEAD_STATUSES).optional(),
    note: z.string().trim().max(1000, "Note is too long (max 1000 characters)").optional().nullable(),
  })
  .refine((v) => v.status !== undefined || v.note !== undefined, { message: "Nothing to update" });
export type LeadUpdateInput = z.output<typeof leadUpdateSchema>;
