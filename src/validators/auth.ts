import { z } from "zod";

export const registerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(3, "Full name must be at least 3 characters")
    .max(80),

  email: z
    .string()
    .trim()
    .email("Invalid email address")
    .max(254)
    .transform((value) => value.toLowerCase()),

  phoneNumber: z
    .string()
    .trim()
    .regex(
      /^\+[1-9]\d{7,14}$/,
      "Enter a valid international phone number"
    ),

  businessName: z
    .string()
    .trim()
    .min(2, "Business name is required")
    .max(100),

  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password is too long")
    .regex(/[A-Z]/, "At least one uppercase letter required in password")
    .regex(/[a-z]/, "At least one lowercase letter required in password")
    .regex(/[0-9]/, "At least one number required in password"),
});

export type RegisterInput = z.infer<typeof registerSchema>;


export const loginSchema = z.object({
  emailOrPhone: z
  .string()
  .trim()
  .min(1, "Email or phone number is required"),
  password: z
  .string()
  .min(1, "Password is required"),
});

export type LoginInput = z.infer<typeof loginSchema>;