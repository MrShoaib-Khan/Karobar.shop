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

export const registerSchema = z.object({
  fullName: z.string().trim().min(3, "Full name must be at least 3 characters").max(80),
  email: z
    .string()
    .trim()
    .email("Invalid email address")
    .max(254)
    .transform((value) => value.toLowerCase()),
  phoneNumber: phoneSchema,
  businessName: z.string().trim().min(2, "Business name is required").max(100),
  password: passwordSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  emailOrPhone: z.string().trim().min(1, "Email or phone number is required").max(254),
  password: z.string().min(1, "Password is required").max(200),
});

export type LoginInput = z.infer<typeof loginSchema>;
