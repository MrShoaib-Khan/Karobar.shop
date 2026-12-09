import { z } from "zod";

import { normalizePhone } from "@/lib/phone";

/** Accepts local (03001234567) or international input; outputs E.164. */
export const phoneSchema = z
  .string()
  .trim()
  .min(1, "Phone number is required")
  .transform((value, ctx) => {
    const normalized = normalizePhone(value);
    if (!normalized) {
      ctx.addIssue({ code: "custom", message: "Enter a valid phone number, e.g. 0300 1234567" });
      return z.NEVER;
    }
    return normalized;
  });

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password is too long")
  .regex(/[A-Z]/, "At least one uppercase letter required in password")
  .regex(/[a-z]/, "At least one lowercase letter required in password")
  .regex(/[0-9]/, "At least one number required in password");

export const loginSchema = z.object({
  emailOrPhone: z.string().trim().min(1, "Email or phone number is required").max(254),
  password: z.string().min(1, "Password is required").max(200),
});

export type LoginInput = z.infer<typeof loginSchema>;

// ---------------------------------------------------------------------------
// Phone OTP
// ---------------------------------------------------------------------------

export const OTP_REQUEST_PURPOSES = ["login", "signup", "verify_phone"] as const;

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit code from the SMS");

export const otpRequestSchema = z.object({
  phone: phoneSchema,
  purpose: z.enum(OTP_REQUEST_PURPOSES, { message: "Unknown purpose" }),
});
export type OtpRequestInput = z.infer<typeof otpRequestSchema>;

const optionalEmail = z
  .string()
  .trim()
  .max(254)
  .optional()
  .nullable()
  .transform((v) => (v ? v.toLowerCase() : undefined))
  .pipe(z.string().email("Invalid email address").optional());

const optionalPassword = z
  .string()
  .optional()
  .nullable()
  .transform((v) => v || undefined)
  .pipe(passwordSchema.optional());

/** Sign-up details (phone verified by the OTP `code`). Email and password are optional. */
export const signupSchema = z.object({
  fullName: z.string().trim().min(3, "Full name must be at least 3 characters").max(80),
  businessName: z.string().trim().min(2, "Business name is required").max(100),
  phone: phoneSchema,
  email: optionalEmail,
  password: optionalPassword,
  code: otpCodeSchema,
  inviteToken: z.string().trim().min(10).max(200).optional().nullable().transform((v) => v || undefined),
});
export type SignupInput = z.infer<typeof signupSchema>;

/** `/api/auth/otp/verify`: log in with a code, or create the account with a code. */
export const otpVerifySchema = z.discriminatedUnion("purpose", [
  z.object({ purpose: z.literal("login"), phone: phoneSchema, code: otpCodeSchema }),
  signupSchema.extend({ purpose: z.literal("signup") }),
]);
export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;
