import type { OrderStatus } from "@/constants/orders";
import type { PaymentMethod } from "@/constants/payments";
import type { ActorDTO } from "@/types/order";

/** Short payment labels for tight spaces. */
export const PAYMENT_SHORT: Record<PaymentMethod, string> = {
  cod: "COD",
  jazzcash: "JazzCash",
  easypaisa: "EasyPaisa",
  bank_transfer: "Bank",
  stripe: "Card",
};

export const PAYMENT_HINTS: Record<PaymentMethod, string> = {
  cod: "Customer pays the rider in cash",
  bank_transfer: "Customer sends money to your bank first",
  jazzcash: "Customer pays to your JazzCash first",
  easypaisa: "Customer pays to your EasyPaisa first",
  stripe: "Card payment online",
};

/** Button label for moving an order to `to` (from `from`). */
export function actionLabel(from: OrderStatus, to: OrderStatus): string {
  switch (to) {
    case "confirmed":
      return "Confirm order";
    case "processing":
      return "Mark processing";
    case "shipped":
      return from === "return_initiated" ? "Send parcel again" : "Mark shipped";
    case "delivered":
      return "Mark delivered";
    case "return_initiated":
      return "Start return";
    case "returned":
      return "Parcel received back";
    case "cancelled":
      return "Cancel order";
    default:
      return to;
  }
}

/** The main next step for a status (shown as the primary button). */
export const PRIMARY_NEXT: Partial<Record<OrderStatus, OrderStatus>> = {
  pending: "confirmed",
  confirmed: "processing",
  processing: "shipped",
  shipped: "delivered",
  return_initiated: "returned",
};

/** Moves that deserve an "are you sure?" step, with what happens next. */
export const CONFIRM_COPY: Partial<Record<OrderStatus, { title: string; body: string; verb: string }>> = {
  delivered: { title: "Mark this order delivered?", body: "Use this when the customer has received the parcel.", verb: "Mark delivered" },
  return_initiated: { title: "Start a return?", body: "The parcel is coming back to you. Stock is added back when you mark it received.", verb: "Start return" },
  returned: { title: "Parcel received back?", body: "The items go back into stock and the order is closed.", verb: "Yes, received" },
  shipped: { title: "Mark this order shipped?", body: "After this the order can't be edited, and cancelling will cost return charges.", verb: "Mark shipped" },
};

export function actorLabel(actor: ActorDTO): string {
  switch (actor.type) {
    case "agent":
      return "AI agent";
    case "system":
      return "Karobar";
    case "customer":
      return "Customer";
    case "admin":
      return actor.name ? `${actor.name} (support)` : "Support";
    default:
      return actor.name ?? "You";
  }
}

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  "order.created": "Order created",
  "order.updated": "Order edited",
  "order.status_changed": "Status changed",
  "order.cancelled": "Order cancelled",
  "order.cancelled_after_pickup": "Cancelled after pickup",
  "order.note_added": "Note added",
  "payment.received": "Payment received",
  "payment.proof_submitted": "Payment screenshot sent",
  "payment.proof_rejected": "Payment screenshot rejected",
  // Phase 3C — returns, refunds, claims, risk
  "order.partially_cancelled": "Items cancelled",
  "order.marked_fake": "Marked as fake order",
  "order.unmarked_fake": "Fake-order mark removed",
  "return.requested": "Return requested",
  "return.approved": "Return approved",
  "return.rejected": "Return rejected",
  "return.received": "Returned item received",
  "return.escalated": "Sent to Karobar support",
  "dispute.not_received": "Customer: parcel not received",
  "refund.created": "Refund recorded",
  "refund.completed": "Refund paid",
  "refund.failed": "Refund failed",
  "claim.opened": "Courier claim opened",
  "claim.reimbursed": "Courier claim reimbursed",
  "claim.rejected": "Courier claim rejected",
  "claim.filed": "Claim filed with the courier",
  // Phase 3A / 3B — courier and payments
  "order.shipment_booked": "Courier booked",
  "order.shipment_cancelled": "Courier booking cancelled",
  "payment.recorded": "Payment recorded",
  "payment.verified": "Payment checked",
  "payment.rejected": "Payment rejected",
  "payment.failed": "Online payment failed",
  "payment.checkout_started": "Customer started paying online",
  "return.completed": "Return completed",
  "return.info_requested": "Asked the customer for details",
  "return.info_answered": "Customer replied",
};

export const AUDIT_FIELD_LABELS: Record<string, string> = {
  status: "Status",
  customer: "Customer",
  address: "Address",
  items: "Items",
  shippingFee: "Delivery charge",
  discount: "Discount",
  subtotal: "Subtotal",
  total: "Total",
  paymentMethod: "Payment",
  customerNote: "Customer note",
  amountRefunded: "Refunded",
  paymentStatus: "Payment status",
  courier: "Courier",
  trackingNumber: "Tracking number",
};

const DONE_TEXT: Partial<Record<OrderStatus, string>> = {
  confirmed: "confirmed",
  processing: "marked processing",
  shipped: "marked shipped",
  delivered: "marked delivered",
  return_initiated: "return started",
  returned: "parcel back, stock updated",
  cancelled: "cancelled",
};

/** Toast text after a status change, e.g. "KRB-1042 confirmed". */
export function doneText(orderNumber: string, to: OrderStatus): string {
  return `${orderNumber} ${DONE_TEXT[to] ?? "updated"}`;
}
