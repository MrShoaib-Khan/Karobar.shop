/**
 * zod schemas for returns, refunds, claims, risk and the public tracking page (shared
 * client/server). Money is integer PKR.
 */
import { z } from "zod";

import { CLAIM_TYPES } from "@/constants/claims";
import { isMethodOffered, METHOD_HIDDEN_MESSAGE } from "@/constants/payments";
import { RETURN_REASONS, RETURN_SHIPPING_PAYERS } from "@/constants/returns";
import { PREPAID_RULE_LEVELS } from "@/constants/risk";

import { objectIdSchema, optionalText } from "./customers";

const money = (label: string) =>
  z.coerce
    .number({ error: `${label} must be a number` })
    .int(`${label} must be whole rupees`)
    .min(0, `${label} can't be negative`)
    .max(10_000_000, `${label} is too large`);

const positiveMoney = (label: string) => money(label).min(1, `${label} must be at least Rs 1`);

const quantity = z.coerce.number().int("Quantity must be a whole number").min(1, "Quantity must be at least 1").max(999, "Quantity is too large");

// ---------------------------------------------------------------------------
// Policy
// ---------------------------------------------------------------------------

/** Reasons a seller can offer (the blueprint's four + "missing item" for partial deliveries). */
export const POLICY_REASON_OPTIONS = ["wrong_item", "damaged", "not_as_described", "changed_mind", "missing_item", "size_issue", "quality_issue"] as const;
export const DEFAULT_ALLOWED_REASONS = ["wrong_item", "damaged", "not_as_described", "changed_mind", "missing_item"] as const;

export const returnPolicySchema = z.object({
  enabled: z.boolean().optional(),
  windowDays: z.coerce.number().int("Whole days only").min(0, "Can't be negative").max(90, "At most 90 days").optional(),
  allowedReasons: z.array(z.enum(RETURN_REASONS)).min(1, "Allow at least one reason").max(RETURN_REASONS.length).optional(),
  requirePhotoProof: z.boolean().optional(),
  returnShippingPaidBy: z.enum(RETURN_SHIPPING_PAYERS).optional(),
  refundMethod: z.enum(["original_payment", "store_credit", "manual"]).optional(),
  allowExchange: z.boolean().optional(),
  policyText: z.string().trim().max(2000, "Keep it under 2000 characters").optional(),
  prepaidRiskLevel: z.enum(PREPAID_RULE_LEVELS).optional(),
});
export type ReturnPolicyInput = z.input<typeof returnPolicySchema>;

// ---------------------------------------------------------------------------
// Public: return request from the tracking page
// ---------------------------------------------------------------------------

export const refundAccountSchema = z
  .object({
    method: z.enum(["jazzcash", "easypaisa", "bank_transfer"], { error: "Choose how you want the money" }).refine(isMethodOffered, METHOD_HIDDEN_MESSAGE),
    accountTitle: z.string({ error: "Enter the account name" }).trim().min(2, "Enter the account name").max(80, "Name is too long"),
    accountNumber: z
      .string({ error: "Enter the account / IBAN number" })
      .trim()
      .transform((v) => v.replace(/[\s-]/g, "").toUpperCase())
      .pipe(z.string().regex(/^[A-Z0-9]{8,34}$/, "Enter a valid mobile wallet, account or IBAN number")),
    bankName: optionalText(80, "Bank name"),
  })
  .refine((v) => v.method !== "bank_transfer" || Boolean(v.bankName), { message: "Enter the bank name", path: ["bankName"] });
export type RefundAccountInput = z.input<typeof refundAccountSchema>;

export const returnRequestItemSchema = z.object({ orderItemId: objectIdSchema, quantity });

export const publicReturnSchema = z.object({
  items: z.array(returnRequestItemSchema).min(1, "Choose at least one item").max(50),
  reason: z.enum(RETURN_REASONS, { error: "Choose a reason" }),
  description: z.string().trim().max(1000, "Keep it under 1000 characters").optional().default(""),
  resolution: z.enum(["refund", "exchange", "replacement"], { error: "Choose what you want" }),
  refundAccount: refundAccountSchema.optional().nullable(),
});
export type PublicReturnInput = z.input<typeof publicReturnSchema>;

export const notReceivedSchema = z.object({
  description: z.string().trim().min(5, "Tell the seller what happened").max(1000, "Keep it under 1000 characters"),
});

export const replySchema = z.object({
  text: z.string().trim().min(1, "Write a reply").max(2000, "Keep it under 2000 characters"),
});

export const escalateSchema = z.object({
  reason: z.string().trim().min(5, "Tell us what went wrong").max(1000, "Keep it under 1000 characters"),
});

export const otpVerifySchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code"),
});

// ---------------------------------------------------------------------------
// Seller review
// ---------------------------------------------------------------------------

export const returnListQuerySchema = z.object({
  tab: z.enum(["needs_review", "awaiting_item", "refunds", "completed", "disputes"]).catch("needs_review").default("needs_review"),
  page: z.coerce.number().int().min(1).catch(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).catch(20).default(20),
  search: z.string().trim().max(100).optional(),
});
export type ReturnListQuery = z.input<typeof returnListQuerySchema>;

export const approveReturnSchema = z
  .object({
    /** refund (full / partial amount), exchange (different items), reship (replacement of the same items). */
    resolution: z.enum(["refund", "exchange", "reship"]),
    /** Approved quantities per item (defaults to what the customer asked for). */
    items: z.array(z.object({ orderItemId: objectIdSchema, quantity: z.coerce.number().int().min(0).max(999) })).max(50).optional(),
    /** Refund amount; defaults to the value of the approved items. */
    amount: money("Refund amount").optional(),
    /** The customer has to send the item back first. */
    requiresReturn: z.boolean().optional().default(true),
    /** Exchange: the new items to send. */
    exchangeItems: z
      .array(
        z.object({
          productId: objectIdSchema,
          quantity,
          variantSelection: z.array(z.object({ name: z.string().trim().min(1).max(40), option: z.string().trim().min(1).max(60) })).max(10).optional().default([]),
        })
      )
      .max(20)
      .optional(),
    /** Shown to the customer (e.g. how to send the parcel back). */
    instructions: optionalText(1000, "Instructions"),
    note: optionalText(1000, "Note"),
  })
  .refine((v) => v.resolution !== "exchange" || (v.exchangeItems?.length ?? 0) > 0, { message: "Choose the items to send instead", path: ["exchangeItems"] });
export type ApproveReturnInput = z.input<typeof approveReturnSchema>;

export const rejectReturnSchema = z.object({
  reason: z.string({ error: "Tell the customer why" }).trim().min(5, "Tell the customer why (at least a few words)").max(1000, "Keep it under 1000 characters"),
});

export const requestInfoSchema = z.object({
  question: z.string({ error: "Write your question" }).trim().min(5, "Write your question").max(1000, "Keep it under 1000 characters"),
});

export const receiveReturnSchema = z.object({
  action: z.enum(["restock", "write_off"], { error: "Choose restock or write off" }),
  note: optionalText(500, "Note"),
});

export const resolveEscalationSchema = z.object({
  resolution: z.string().trim().min(3, "Describe the outcome").max(1000),
});

// ---------------------------------------------------------------------------
// Refunds
// ---------------------------------------------------------------------------

/** `original` = back to the order's prepaid method (manual in V1, the seller enters the reference). */
export const SELLER_REFUND_METHODS = ["original", "jazzcash", "easypaisa", "bank_transfer", "cash", "store_credit"] as const;

export const createRefundSchema = z.object({
  orderId: objectIdSchema,
  amount: positiveMoney("Refund amount"),
  items: z.array(returnRequestItemSchema).max(50).optional(),
  method: z.enum(SELLER_REFUND_METHODS, { error: "Choose how you'll pay the refund" }).refine(isMethodOffered, METHOD_HIDDEN_MESSAGE),
  reason: z.string({ error: "Add a reason" }).trim().min(2, "Add a reason").max(500),
  destination: z
    .object({ accountTitle: optionalText(80, "Account name"), accountNumber: optionalText(40, "Account number"), bankName: optionalText(80, "Bank name") })
    .optional()
    .nullable(),
});
export type CreateRefundInput = z.input<typeof createRefundSchema>;

export const completeRefundSchema = z.object({
  reference: z.string({ error: "Enter the transaction reference" }).trim().min(3, "Enter the transaction reference / ID").max(100),
});

export const failRefundSchema = z.object({
  reason: z.string({ error: "Tell us what went wrong" }).trim().min(3, "Tell us what went wrong").max(500),
});

export const refundListQuerySchema = z.object({
  status: z.enum(["pending", "completed", "failed", "cancelled", "all"]).catch("pending").default("pending"),
  orderId: objectIdSchema.optional(),
  page: z.coerce.number().int().min(1).catch(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).catch(20).default(20),
});

// ---------------------------------------------------------------------------
// Cancellations
// ---------------------------------------------------------------------------

export const partialCancelSchema = z.object({
  items: z.array(returnRequestItemSchema).min(1, "Choose what to cancel").max(50),
  reason: optionalText(300, "Reason"),
});
export type PartialCancelInput = z.input<typeof partialCancelSchema>;

export const cancelWithRefundSchema = z.object({
  reason: optionalText(300, "Reason"),
  acceptRto: z.boolean().optional().default(false),
});

// ---------------------------------------------------------------------------
// Claims
// ---------------------------------------------------------------------------

export const createClaimSchema = z.object({
  orderId: objectIdSchema,
  type: z.enum(CLAIM_TYPES, { error: "Choose what happened" }),
  declaredValue: money("Declared value").optional(),
  description: optionalText(2000, "Description"),
  evidence: z.array(objectIdSchema).max(10, "At most 10 photos").optional().default([]),
  returnRequestId: objectIdSchema.optional(),
});
export type CreateClaimInput = z.input<typeof createClaimSchema>;

export const fileClaimSchema = z.object({
  courierReference: z.string({ error: "Enter the courier's claim number" }).trim().min(2, "Enter the courier's claim / complaint number").max(100),
});

export const resolveClaimSchema = z
  .object({
    outcome: z.enum(["reimbursed", "rejected"]),
    amount: money("Amount").optional(),
    reason: optionalText(500, "Reason"),
  })
  .refine((v) => v.outcome !== "reimbursed" || (v.amount ?? 0) > 0, { message: "Enter the amount the courier paid", path: ["amount"] })
  .refine((v) => v.outcome !== "rejected" || Boolean(v.reason), { message: "Add the courier's reason", path: ["reason"] });

export const claimListQuerySchema = z.object({
  status: z.enum(["open", "filed", "reimbursed", "rejected", "active", "all"]).catch("active").default("active"),
  orderId: objectIdSchema.optional(),
});

// ---------------------------------------------------------------------------
// Risk
// ---------------------------------------------------------------------------

export const fakeOrderSchema = z.object({
  fake: z.boolean(),
  block: z.boolean().optional().default(false),
  reason: optionalText(300, "Reason"),
});
