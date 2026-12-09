import { z } from "zod";

import { PROVINCES, WEEKDAYS } from "@/constants/geo";
import { BUSINESS_CATEGORIES } from "@/constants/users";

import { otpCodeSchema, passwordSchema, phoneSchema } from "./auth";

export const businessNameSchema = z.string().trim().min(2, "Business name is required").max(100, "Keep it under 100 characters");
export const categorySchema = z.enum(BUSINESS_CATEGORIES, { message: "Choose a category" });
export const provinceSchema = z.union([z.enum(PROVINCES), z.literal("")], { message: "Choose a province" });

const optionalText = (max: number, label: string) => z.string().trim().max(max, `${label} must be under ${max} characters`);

// ---------------------------------------------------------------------------
// Onboarding wizard
// ---------------------------------------------------------------------------

export const onboardingStepSchema = z.discriminatedUnion("step", [
  z.object({ step: z.literal("business"), businessName: businessNameSchema, category: categorySchema }),
  z.object({
    step: z.literal("location"),
    city: z.string().trim().min(2, "Enter your city").max(100),
    province: provinceSchema.optional(),
    address: optionalText(300, "Address").optional(),
  }),
  z.object({ step: z.literal("product"), action: z.enum(["done", "skip"]) }),
  z.object({ step: z.literal("channel"), action: z.enum(["done", "skip"]) }),
]);
export type OnboardingStepInput = z.infer<typeof onboardingStepSchema>;

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export const profileSchema = z
  .object({
    businessName: businessNameSchema,
    category: z.union([categorySchema, z.literal("")]),
    description: optionalText(1000, "Description"),
    city: optionalText(100, "City"),
    province: provinceSchema,
    address: optionalText(300, "Address"),
    contactPhone: z.union([z.literal(""), phoneSchema]),
  })
  .partial();
export type ProfileInput = z.infer<typeof profileSchema>;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const dayHoursSchema = z
  .object({
    open: z.string().regex(HHMM, "Use a time like 09:00"),
    close: z.string().regex(HHMM, "Use a time like 21:00"),
    closed: z.boolean(),
  })
  .refine((d) => d.closed || d.close > d.open, { message: "Closing time must be after opening time", path: ["close"] });

export const operatingHoursSchema = z.object({
  operatingHours: z.object(Object.fromEntries(WEEKDAYS.map((d) => [d, dayHoursSchema])) as Record<(typeof WEEKDAYS)[number], typeof dayHoursSchema>),
});
export type OperatingHoursInput = z.infer<typeof operatingHoursSchema>;

export const accountSchema = z
  .object({
    fullName: z.string().trim().min(3, "Full name must be at least 3 characters").max(80),
    /** "" removes the email. */
    email: z.union([z.literal(""), z.string().trim().max(254).email("Invalid email address").transform((v) => v.toLowerCase())]),
  })
  .partial();
export type AccountInput = z.infer<typeof accountSchema>;

export const passwordChangeSchema = z.object({
  currentPassword: z.string().max(200).optional(),
  newPassword: passwordSchema,
});
export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;

export const phoneChangeSchema = z.object({ phone: phoneSchema, code: otpCodeSchema });

export const MAX_COD_LIMIT = 10_000_000;

export const orderSettingsSchema = z
  .object({
    confirmSlaHours: z.number().int("Use whole hours").min(1, "At least 1 hour").max(24 * 14, "At most 14 days (336 hours)"),
    codLimit: z.number().int("Use whole rupees").min(0, "Can't be negative").max(MAX_COD_LIMIT, "That's too high"),
    autoCancelUnconfirmed: z.boolean(),
    lowStockAlerts: z.boolean(),
  })
  .partial();
export type OrderSettingsInput = z.infer<typeof orderSettingsSchema>;

export const deletionRequestSchema = z.object({
  confirm: z.literal(true, { message: "Please confirm" }),
  reason: optionalText(500, "Reason").optional(),
});
