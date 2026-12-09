import { z } from "zod";

import { PROVINCES } from "@/constants/geo";
import { normalizePhone } from "@/lib/phone";
import { CUSTOMER_SEGMENTS } from "@/types/customer";

/** Optional free text: trims, treats "" as not given. */
export const optionalText = (max: number, label = "This") =>
  z
    .string()
    .trim()
    .max(max, `${label} is too long (max ${max} characters)`)
    .optional()
    .nullable()
    .transform((v) => (v ? v : undefined));

/** Accepts 0300 1234567, 03001234567, +923001234567 … → E.164. */
export const phoneSchema = z
  .string({ error: "Enter a phone number" })
  .trim()
  .min(1, "Enter a phone number")
  .refine((v) => normalizePhone(v) !== null, "Enter a valid phone number, e.g. 0300 1234567")
  .transform((v) => normalizePhone(v) as string);

export const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

export const addressInputSchema = z.object({
  label: optionalText(40, "Label"),
  line1: z.string({ error: "Enter the address" }).trim().min(3, "Enter the full address (house, street)").max(200, "Address is too long"),
  line2: optionalText(200, "Address line 2"),
  area: optionalText(120, "Area"),
  city: z.string({ error: "Enter the city" }).trim().min(2, "Enter the city").max(100, "City is too long"),
  province: z
    .union([z.enum(PROVINCES, { error: "Choose a province" }), z.literal("")])
    .optional()
    .nullable()
    .transform((v) => v || undefined),
  postalCode: optionalText(10, "Postal code"),
  landmark: optionalText(200, "Landmark"),
});
export type AddressInput = z.input<typeof addressInputSchema>;
export type Address = z.output<typeof addressInputSchema>;

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .optional()
  .nullable()
  .transform((v) => (v ? v : undefined))
  .refine((v) => v === undefined || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email");

export const customerCreateSchema = z.object({
  name: z.string({ error: "Enter the customer's name" }).trim().min(2, "Enter the customer's name").max(120, "Name is too long"),
  phone: phoneSchema,
  email: emailSchema,
  addresses: z.array(addressInputSchema).max(10, "At most 10 addresses").optional(),
  notes: optionalText(2000, "Notes"),
  tags: z.array(z.string().trim().toLowerCase().min(1).max(30)).max(20).optional(),
});
export type CustomerCreateInput = z.input<typeof customerCreateSchema>;
export type CustomerCreate = z.output<typeof customerCreateSchema>;

export const customerUpdateSchema = customerCreateSchema.partial().refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type CustomerUpdateInput = z.input<typeof customerUpdateSchema>;
export type CustomerUpdate = z.output<typeof customerUpdateSchema>;

export const customerBlockSchema = z
  .object({
    blocked: z.boolean(),
    reason: optionalText(300, "Reason"),
  })
  .refine((v) => !v.blocked || Boolean(v.reason), { message: "Tell us why you're blocking this customer", path: ["reason"] });
export type CustomerBlockInput = z.input<typeof customerBlockSchema>;

const intParam = (min: number, max: number, fallback: number) =>
  z.coerce.number().int().min(min).max(max).catch(fallback).default(fallback);

export const customerListQuerySchema = z.object({
  search: optionalText(100),
  segment: z.enum([...CUSTOMER_SEGMENTS, "all"]).catch("all").default("all"),
  status: z.enum(["active", "blocked", "all"]).catch("all").default("all"),
  page: intParam(1, 100_000, 1),
  limit: intParam(1, 100, 20),
});
export type CustomerListQuery = z.output<typeof customerListQuerySchema>;
