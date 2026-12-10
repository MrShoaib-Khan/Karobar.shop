/**
 * Payloads for returns, refunds, claims, risk and the public tracking page (Phase 3C).
 * Ids are strings, dates ISO strings, money integer PKR.
 */
import type { ClaimStatus, ClaimType } from "@/constants/claims";
import type { Courier } from "@/constants/couriers";
import type { OrderStatus } from "@/constants/orders";
import type { PaymentMethod, PaymentStatus, RefundMethod, RefundStatus } from "@/constants/payments";
import type { ReturnReason, ReturnResolution, ReturnShippingPayer, ReturnStatus, ReturnType } from "@/constants/returns";
import type { PrepaidRuleLevel, RiskLevel } from "@/constants/risk";

import type { ActorDTO } from "./order";

export type ReturnRefundMethod = "original_payment" | "store_credit" | "manual";
export type RefundSource = "return" | "cancellation" | "partial_cancellation" | "exchange_difference" | "manual";
export type RefundAccountMethod = "jazzcash" | "easypaisa" | "bank_transfer";

export interface ReturnPolicyDTO {
  enabled: boolean;
  windowDays: number;
  allowedReasons: ReturnReason[];
  requirePhotoProof: boolean;
  returnShippingPaidBy: ReturnShippingPayer;
  refundMethod: ReturnRefundMethod;
  allowExchange: boolean;
  policyText: string;
  prepaidRiskLevel: PrepaidRuleLevel;
  updatedAt: string | null;
}

export interface ReturnItemDTO {
  orderItemId: string;
  name: string;
  quantity: number;
  approvedQuantity: number | null;
  unitPrice: number;
  imageUrl: string | null;
}

/** Seller views of a return request. */
export type ReturnTab = "needs_review" | "awaiting_item" | "refunds" | "completed" | "disputes";

export interface ReturnSummaryDTO {
  id: string;
  orderId: string;
  orderNumber: string;
  customer: { id: string; name: string };
  type: ReturnType;
  reason: ReturnReason;
  status: ReturnStatus;
  requestedResolution: ReturnResolution | null;
  resolution: ReturnResolution;
  isDispute: boolean;
  escalated: boolean;
  waitingForCustomer: boolean;
  itemsCount: number;
  requestedAmount: number;
  approvedAmount: number | null;
  photosCount: number;
  createdAt: string;
}

export interface ReturnDetailDTO extends ReturnSummaryDTO {
  description: string;
  items: ReturnItemDTO[];
  photos: { id: string; url: string }[];
  returnShippingPaidBy: ReturnShippingPayer;
  requiresReturn: boolean;
  sellerNote: string | null;
  rejectionReason: string | null;
  instructions: string | null;
  /** Decrypted for the seller, to pay a COD refund. */
  refundAccount: { method: RefundAccountMethod; accountTitle: string; accountNumber: string; bankName: string | null } | null;
  infoRequest: { question: string; askedAt: string; answer: string | null; answeredAt: string | null; photos: { id: string; url: string }[] } | null;
  escalation: { at: string; reason: string; resolvedAt: string | null; resolution: string | null } | null;
  receivedAt: string | null;
  restockAction: "restock" | "write_off" | null;
  priceDifference: number | null;
  replacementOrder: { id: string; orderNumber: string; total: number } | null;
  refunds: RefundDTO[];
  claims: ClaimDTO[];
  order: {
    id: string;
    orderNumber: string;
    status: OrderStatus;
    paymentMethod: PaymentMethod;
    paymentStatus: PaymentStatus;
    total: number;
    amountPaid: number;
    amountRefunded: number;
    deliveredAt: string | null;
    courier: Courier | null;
    trackingNumber: string | null;
  };
  risk: RiskDTO | null;
  phoneVerified: boolean;
  statusHistory: { status: ReturnStatus; at: string; by: ActorDTO; note?: string }[];
  updatedAt: string;
}

export type ReturnCounts = Record<ReturnTab, number>;

export interface ReturnListDTO {
  items: ReturnSummaryDTO[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: ReturnCounts;
}

export interface RefundDTO {
  id: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  returnRequestId: string | null;
  amount: number;
  method: RefundMethod;
  toOriginalMethod: boolean;
  status: RefundStatus;
  source: RefundSource;
  reason: string | null;
  reference: string | null;
  destination: { accountTitle: string | null; accountNumber: string | null; bankName: string | null } | null;
  items: { orderItemId: string; name: string; quantity: number }[];
  failureReason: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface ClaimDTO {
  id: string;
  orderId: string;
  orderNumber: string;
  returnRequestId: string | null;
  type: ClaimType;
  status: ClaimStatus;
  courier: Courier | null;
  courierName: string;
  trackingNumber: string | null;
  declaredValue: number;
  description: string | null;
  evidence: { id: string; url: string }[];
  courierReference: string | null;
  howToFile: string;
  proofNeeded: string;
  timeline: string;
  filedAt: string | null;
  expectedBy: string | null;
  resolvedAt: string | null;
  reimbursedAmount: number | null;
  rejectionReason: string | null;
  createdAt: string;
}

export interface RiskReasonDTO {
  code: string;
  label: string;
  points: number;
}

export interface RiskDTO {
  customerId: string;
  score: number;
  level: RiskLevel;
  reasons: RiskReasonDTO[];
  isBlocked: boolean;
  fakeOrderIds: string[];
  updatedAt: string | null;
}

/** Everything the order screen's Returns panel needs. */
export interface OrderReturnsDTO {
  orderId: string;
  requests: ReturnSummaryDTO[];
  refunds: RefundDTO[];
  claims: ClaimDTO[];
  risk: RiskDTO | null;
  /** Money that can still be refunded (paid − refunded − pending refunds). */
  refundable: number;
  /** Customer paid the rider (COD) or in advance. */
  paid: number;
  markedFake: boolean;
  /** Public tracking page path, /track/<token>. */
  trackUrl: string;
  canPartialCancel: boolean;
  canReportCourierProblem: boolean;
}

// ---------------------------------------------------------------------------
// Public tracking page
// ---------------------------------------------------------------------------

export interface TrackStepDTO {
  key: string;
  label: string;
  hint: string;
  at: string | null;
  state: "done" | "current" | "upcoming" | "problem";
}

export interface TrackItemDTO {
  id: string;
  name: string;
  options: string;
  quantity: number;
  /** How many more of this item can be put in a return request. */
  returnableQuantity: number;
  unitPrice: number;
  imageUrl: string | null;
}

export interface TrackRequestDTO {
  id: string;
  status: ReturnStatus;
  statusLabel: string;
  isDispute: boolean;
  reasonLabel: string;
  resolution: ReturnResolution;
  items: { name: string; quantity: number }[];
  /** Seller's message for the customer (instructions, rejection reason, question). */
  message: string | null;
  needsReply: boolean;
  canEscalate: boolean;
  escalated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TrackDTO {
  orderNumber: string;
  status: OrderStatus;
  statusTitle: string;
  statusText: string;
  placedAt: string;
  deliveredAt: string | null;
  steps: TrackStepDTO[];
  items: TrackItemDTO[];
  total: number;
  paymentLabel: string;
  /** Money still due on a prepaid order, with the public pay page; null when nothing is due. */
  payment: { due: number; payUrl: string } | null;
  courier: {
    name: string;
    trackingNumber: string | null;
    /** The courier's own site, where the customer can track with the number. */
    website: string | null;
    /** Courier updates in plain words, newest first. */
    events: { at: string; text: string; location: string | null }[];
    /** Booked with the test courier (no real courier on this server). */
    testMode: boolean;
  } | null;
  address: { area: string | null; city: string; line: string };
  customerFirstName: string;
  phoneMasked: string;
  seller: { name: string; whatsappUrl: string | null; logoUrl: string | null };
  policy: {
    enabled: boolean;
    windowDays: number;
    reasons: { value: ReturnReason; label: string }[];
    photoRequired: boolean;
    allowExchange: boolean;
    returnShippingText: string;
    policyText: string;
  };
  returns: {
    canRequest: boolean;
    /** Why a return can't be requested (shown in plain words), null when it can. */
    blockedReason: string | null;
    windowEndsAt: string | null;
    canReportNotReceived: boolean;
    needsRefundAccount: boolean;
  };
  requests: TrackRequestDTO[];
  /** The visitor verified the order phone with an OTP (session cookie). */
  verified: boolean;
}
