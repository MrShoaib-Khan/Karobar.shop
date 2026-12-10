/** Plain-words labels for the returns screens (client-safe). */
import { CLAIM_STATUS_LABELS, CLAIM_TYPE_LABELS, type ClaimStatus, type ClaimType } from "@/constants/claims";
import type { RefundMethod } from "@/constants/payments";
import { RETURN_REASON_LABELS, type ReturnReason, type ReturnResolution, type ReturnShippingPayer } from "@/constants/returns";
import type { RefundSource, ReturnSummaryDTO, ReturnTab } from "@/types/returns";

export { CLAIM_STATUS_LABELS, CLAIM_TYPE_LABELS, RETURN_REASON_LABELS };
export type { ClaimStatus, ClaimType, ReturnReason };

export const TAB_LABELS: Record<ReturnTab | "policy", string> = {
  needs_review: "Needs review",
  awaiting_item: "Waiting for item",
  refunds: "Refunds to pay",
  completed: "Completed",
  disputes: "Disputes",
  policy: "Policy",
};
export const TAB_ORDER: (ReturnTab | "policy")[] = ["needs_review", "awaiting_item", "refunds", "disputes", "completed", "policy"];

export const RESOLUTION_LABELS: Record<ReturnResolution, string> = {
  refund: "Refund",
  exchange: "Exchange",
  reship: "Replacement",
  none: "No action",
};

export const REFUND_METHOD_LABELS: Record<RefundMethod, string> = {
  jazzcash: "JazzCash",
  easypaisa: "EasyPaisa",
  bank_transfer: "Bank transfer",
  stripe: "Card",
  cash: "Cash",
  store_credit: "Store credit",
};

export const REFUND_SOURCE_LABELS: Record<RefundSource, string> = {
  return: "Return",
  cancellation: "Order cancelled",
  partial_cancellation: "Items cancelled",
  exchange_difference: "Exchange difference",
  manual: "Refund",
};

export const SHIPPING_PAYER_LABELS: Record<ReturnShippingPayer, string> = {
  seller: "You (the seller)",
  customer: "The customer",
  depends_on_reason: "Depends on reason",
};

/** Reasons a seller can offer (the blueprint's four + "missing item" and two clothing extras). */
export const POLICY_REASONS: ReturnReason[] = ["wrong_item", "damaged", "not_as_described", "missing_item", "changed_mind", "size_issue", "quality_issue"];

export function requestTitle(r: Pick<ReturnSummaryDTO, "isDispute" | "reason">): string {
  return r.isDispute ? "Parcel not received" : RETURN_REASON_LABELS[r.reason];
}

/** Status pill text for a request in the seller's lists. */
export function requestStatus(r: Pick<ReturnSummaryDTO, "status" | "waitingForCustomer">): string {
  if (r.waitingForCustomer) return "waiting_customer";
  return r.status;
}
