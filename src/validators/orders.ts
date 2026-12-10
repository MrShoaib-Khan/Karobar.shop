import { z } from "zod";

import { ORDER_CHANNELS } from "@/constants/channels";
import { ORDER_STATUSES } from "@/constants/orders";
import { isMethodOffered, METHOD_HIDDEN_MESSAGE, PAYMENT_METHODS, PAYMENT_STATUSES } from "@/constants/payments";

import { addressInputSchema, objectIdSchema, optionalText, phoneSchema } from "./customers";

const money = (label: string) =>
  z.coerce
    .number({ error: `${label} must be a number` })
    .int(`${label} must be whole rupees`)
    .min(0, `${label} can't be negative`)
    .max(10_000_000, `${label} is too large`);

export const variantSelectionSchema = z.object({
  name: z.string().trim().min(1).max(40),
  option: z.string().trim().min(1).max(60),
});

export const orderItemInputSchema = z.object({
  productId: objectIdSchema,
  quantity: z.coerce.number().int("Quantity must be a whole number").min(1, "Quantity must be at least 1").max(999, "Quantity is too large"),
  variantSelection: z.array(variantSelectionSchema).max(10).optional().default([]),
});
export type OrderItemInput = z.input<typeof orderItemInputSchema>;

export const orderCustomerInputSchema = z.object({
  name: z.string({ error: "Enter the customer's name" }).trim().min(2, "Enter the customer's name").max(120, "Name is too long"),
  phone: phoneSchema,
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .optional()
    .nullable()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email"),
});

export const createOrderSchema = z.object({
  customer: orderCustomerInputSchema,
  items: z.array(orderItemInputSchema).min(1, "Add at least one product").max(50, "At most 50 lines per order"),
  shippingAddress: addressInputSchema,
  shippingFee: money("Delivery charge").optional().default(0),
  discount: money("Discount").optional().default(0),
  paymentMethod: z.enum(PAYMENT_METHODS).refine(isMethodOffered, METHOD_HIDDEN_MESSAGE).optional().default("cod"),
  channel: z.enum(ORDER_CHANNELS).optional().default("manual"),
  customerNote: optionalText(1000, "Customer note"),
  /** Optional first internal note. */
  note: optionalText(2000, "Note"),
});
export type CreateOrderInput = z.input<typeof createOrderSchema>;
export type CreateOrderData = z.output<typeof createOrderSchema>;

export const updateOrderSchema = z
  .object({
    customer: orderCustomerInputSchema.optional(),
    items: z.array(orderItemInputSchema).min(1, "An order needs at least one product").max(50).optional(),
    shippingAddress: addressInputSchema.optional(),
    shippingFee: money("Delivery charge").optional(),
    discount: money("Discount").optional(),
    paymentMethod: z.enum(PAYMENT_METHODS).optional(),
    customerNote: z.string().trim().max(1000).optional().nullable(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), "Nothing to update");
export type UpdateOrderInput = z.input<typeof updateOrderSchema>;
export type UpdateOrderData = z.output<typeof updateOrderSchema>;

export const transitionOrderSchema = z.object({
  to: z.enum(ORDER_STATUSES, { error: "Choose a valid status" }),
  note: optionalText(500, "Note"),
  reason: optionalText(300, "Reason"),
});
export type TransitionOrderInput = z.input<typeof transitionOrderSchema>;

export const cancelOrderSchema = z.object({
  reason: optionalText(300, "Reason"),
  acceptRto: z.boolean().optional().default(false),
});
export type CancelOrderInput = z.input<typeof cancelOrderSchema>;

export const orderNoteSchema = z.object({
  text: z.string({ error: "Write a note" }).trim().min(1, "Write a note").max(2000, "Note is too long (max 2000 characters)"),
});

const isoDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .optional()
  .catch(undefined);

const intParam = (min: number, max: number, fallback: number) => z.coerce.number().int().min(min).max(max).catch(fallback).default(fallback);

export const orderListQuerySchema = z.object({
  status: z.enum([...ORDER_STATUSES, "all"]).catch("all").default("all"),
  channel: z.enum(ORDER_CHANNELS).optional().catch(undefined),
  paymentMethod: z.enum(PAYMENT_METHODS).optional().catch(undefined),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional().catch(undefined),
  customerId: objectIdSchema.optional().catch(undefined),
  /** Inclusive days in Pakistan time (YYYY-MM-DD). */
  from: isoDay,
  to: isoDay,
  search: optionalText(100),
  page: intParam(1, 100_000, 1),
  limit: intParam(1, 100, 20),
});
export type OrderListQuery = z.output<typeof orderListQuerySchema>;
export type OrderListFilters = Partial<Omit<OrderListQuery, "page" | "limit">> & { page?: number; limit?: number };
