import { z } from "zod";

import { COURIERS } from "@/constants/couriers";
import { DEFAULT_COURIER_RULES } from "@/models/ShippingSettings";

import { objectIdSchema, optionalText, phoneSchema } from "./customers";

const rupees = (label: string, max = 10_000_000) =>
  z.coerce
    .number({ error: `${label} must be a number` })
    .int(`${label} must be whole rupees`)
    .min(0, `${label} can't be negative`)
    .max(max, `${label} is too large`);

export const weightGramsSchema = z.coerce
  .number({ error: "Enter the parcel weight" })
  .int("Weight must be whole grams")
  .min(1, "Enter the parcel weight")
  .max(100_000, "Parcels over 100 kg can't be booked here");

const cm = z.coerce.number().min(0, "Can't be negative").max(300, "Too large (max 300 cm)");
export const dimensionsSchema = z
  .object({ lengthCm: cm, widthCm: cm, heightCm: cm })
  .nullable()
  .optional()
  .transform((d) => (d && d.lengthCm > 0 && d.widthCm > 0 && d.heightCm > 0 ? d : undefined));

export const courierSchema = z.enum(COURIERS, { error: "Choose a courier" });

export const quoteSchema = z.object({
  originCity: optionalText(100, "Pickup city"),
  destinationCity: z.string({ error: "Choose the customer's city" }).trim().min(2, "Choose the customer's city").max(100),
  weightGrams: weightGramsSchema,
  dimensionsCm: dimensionsSchema,
  codAmount: rupees("Cash to collect").default(0),
  fragile: z.coerce.boolean().optional().default(false),
});
export type QuoteRequest = z.output<typeof quoteSchema>;

export const citySearchSchema = z.object({
  search: z.string().trim().max(100).optional().default(""),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
});

export const bookShipmentSchema = z.object({
  orderId: objectIdSchema,
  courier: courierSchema.optional(),
  weightGrams: weightGramsSchema.optional(),
  dimensionsCm: dimensionsSchema,
  pieces: z.coerce.number().int("Pieces must be a whole number").min(1, "At least 1 piece").max(50, "At most 50 pieces").optional(),
  codAmount: rupees("Cash to collect").optional(),
  fragile: z.boolean().optional(),
  contents: optionalText(200, "Contents"),
});
export type BookShipmentInput = z.input<typeof bookShipmentSchema>;

export const bulkBookSchema = z.object({
  orderIds: z.array(objectIdSchema).min(1, "Choose at least one order").max(50, "Book at most 50 orders at a time"),
});

export const pickupRequestSchema = z.object({
  shipmentIds: z.array(objectIdSchema).min(1, "Choose at least one parcel").max(100, "At most 100 parcels at a time"),
});

export const editShipmentSchema = z
  .object({
    weightGrams: weightGramsSchema.optional(),
    dimensionsCm: dimensionsSchema,
    pieces: z.coerce.number().int().min(1).max(50).optional(),
    codAmount: rupees("Cash to collect").optional(),
    destination: z
      .object({
        name: z.string().trim().min(2, "Enter the receiver's name").max(100).optional(),
        phone: phoneSchema.optional(),
        line1: z.string().trim().min(3, "Enter the full address").max(300),
        area: optionalText(120, "Area"),
        city: z.string().trim().min(2, "Choose the city").max(100),
      })
      .optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: "Nothing to change" });
export type EditShipmentInput = z.input<typeof editShipmentSchema>;

export const shippingSettingsSchema = z
  .object({
    useBusinessAddress: z.boolean().default(true),
    pickupAddress: z
      .object({
        name: optionalText(100, "Name"),
        phone: phoneSchema.optional().nullable().or(z.literal("").transform(() => undefined)),
        line1: z.string().trim().min(3, "Enter the pickup address").max(300),
        area: optionalText(120, "Area"),
        city: z.string().trim().min(2, "Choose the pickup city").max(100),
      })
      .nullable()
      .optional(),
    defaultCourierRule: z.enum(DEFAULT_COURIER_RULES).default("cheapest_cod"),
    preferredCourier: courierSchema.nullable().optional(),
    fragileDefault: z.boolean().default(false),
    defaultWeightGrams: weightGramsSchema.default(500),
  })
  .superRefine((v, ctx) => {
    if (!v.useBusinessAddress && !v.pickupAddress) ctx.addIssue({ code: "custom", path: ["pickupAddress", "line1"], message: "Enter the pickup address" });
    if (v.defaultCourierRule === "preferred" && !v.preferredCourier) ctx.addIssue({ code: "custom", path: ["preferredCourier"], message: "Choose your courier" });
  });
export type ShippingSettingsInput = z.input<typeof shippingSettingsSchema>;

export const SHIPPING_TABS = ["to_book", "booked", "in_transit", "problems", "delivered"] as const;
export type ShippingTab = (typeof SHIPPING_TABS)[number];

export const shippingListQuerySchema = z.object({
  tab: z.enum(SHIPPING_TABS).optional().default("to_book"),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});
export type ShippingListQuery = z.input<typeof shippingListQuerySchema>;

export const reattemptSchema = z.object({ note: optionalText(300, "Note") });

export const advanceMockSchema = z.object({
  to: z.enum(["picked_up", "in_transit", "out_for_delivery", "delivered", "failed_attempt", "ready_for_return", "returning", "returned", "lost"]).optional(),
  billedWeightGrams: z.coerce.number().int().min(1).max(100_000).optional(),
});
