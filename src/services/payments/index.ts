/**
 * Payments (Phase 3B). Other modules call:
 * - `recordPayment(sellerId, orderId, { amount, method, reference, proofFileId?, provider? }, actor, { session?, paymentId? })`
 * - `approvePayment` / `rejectPayment` (proof review), `markOrderPaid`
 * - `getPayPage` / `submitProof` / `startCheckout` / `handleGatewayCallback` (public pay page)
 */
export { recordPayment, approvePayment, rejectPayment, nextPaymentStatus, PAYMENT_ERROR_CODES, type RecordPaymentInput, type RecordPaymentOptions } from "./record";
export { getPaymentSettings, updatePaymentSettings, loadPaymentSettings, customerMethods, DEFAULT_PAYMENT_SETTINGS } from "./settings";
export { listPayments, getOrderPayments, markOrderPaid, paymentMessages } from "./orders";
export {
  getPayPage,
  submitProof,
  startCheckout,
  handleGatewayCallback,
  payPageState,
  newPaymentRef,
  PAY_LINK_TTL_DAYS,
  MAX_PENDING_PROOFS,
  PROOF_LIMITS,
  CHECKOUT_LIMITS,
} from "./public";
export { toPaymentDTO, dueOf, overpaidOf } from "./serialize";
