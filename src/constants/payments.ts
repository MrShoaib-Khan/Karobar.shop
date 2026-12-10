/** Order-level payment status. */
export const PAYMENT_STATUSES = [
  "unpaid",
  "partially_paid",
  "paid",
  "partially_refunded",
  "refunded",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: "Unpaid",
  partially_paid: "Partially paid",
  paid: "Paid",
  partially_refunded: "Partially refunded",
  refunded: "Refunded",
};

export const PAYMENT_STATUS_TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  unpaid: ["partially_paid", "paid"],
  partially_paid: ["paid", "refunded", "partially_refunded"],
  paid: ["partially_refunded", "refunded"],
  partially_refunded: ["refunded"],
  refunded: [],
};

export function canTransitionPayment(from: PaymentStatus, to: PaymentStatus): boolean {
  return PAYMENT_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

export const PAYMENT_METHODS = [
  "cod",
  "jazzcash",
  "easypaisa",
  "bank_transfer",
  "stripe",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/**
 * EasyPaisa is hidden for now (founder decision, 2026-12-10): it has no public merchant API, so
 * nobody can pick it for new orders, payments, refunds or payment settings. Records that already
 * say EasyPaisa still show and work. Set to `true` to bring it back everywhere at once.
 */
export const EASYPAISA_ENABLED = false;

/** False for a method that exists in old data but can't be chosen right now. */
export function isMethodOffered(method: string): boolean {
  return EASYPAISA_ENABLED || method !== "easypaisa";
}

/** `list` without the methods that are hidden right now (keeps the list's own type). */
export function offeredMethods<T extends string>(list: readonly T[]): T[] {
  return list.filter(isMethodOffered);
}

/** Zod refinement message for a hidden method. */
export const METHOD_HIDDEN_MESSAGE = "EasyPaisa isn't available right now. Choose another way.";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cod: "Cash on Delivery",
  jazzcash: "JazzCash",
  easypaisa: "EasyPaisa",
  bank_transfer: "Bank Transfer",
  stripe: "Card (Stripe)",
};

/** Status of an individual Payment record (one attempt / proof / transaction). */
export const PAYMENT_RECORD_STATUSES = [
  "pending",
  "submitted",
  "verified",
  "rejected",
  "failed",
  "refunded",
] as const;
export type PaymentRecordStatus = (typeof PAYMENT_RECORD_STATUSES)[number];

export const REFUND_METHODS = [
  "jazzcash",
  "easypaisa",
  "bank_transfer",
  "stripe",
  "cash",
  "store_credit",
] as const;
export type RefundMethod = (typeof REFUND_METHODS)[number];

export const REFUND_STATUSES = ["pending", "completed", "failed", "cancelled"] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];
