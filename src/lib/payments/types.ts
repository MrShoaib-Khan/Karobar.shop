import { HttpError } from "@/lib/api/errors";

export type GatewayName = "mock" | "jazzcash" | "easypaisa" | "stripe";

/** What a gateway needs to start a checkout (no secrets, no internal ids beyond our own ref). */
export interface CheckoutOrder {
  /** Our unique transaction reference (stored as `Payment.providerRef`). */
  ref: string;
  orderNumber: string;
  businessName: string;
  description: string;
  /** Absolute URL of the public pay page (`https://…/pay/<token>`). */
  payPageUrl: string;
  /** Absolute base URL of the app (callbacks are built from it). */
  baseUrl: string;
  customerEmail?: string | null;
}

/** Either send the customer to a URL, or auto-submit a form to the gateway (JazzCash page redirection). */
export interface CheckoutResult {
  redirectUrl?: string;
  formPost?: { action: string; fields: Record<string, string> };
  /** Gateway-side id (e.g. Stripe Checkout Session id), kept in `Payment.raw`. */
  gatewayId?: string | null;
}

/** A gateway's callback / webhook request, untouched. */
export interface CallbackPayload {
  /** Raw request body (signatures are computed over it). */
  body: string;
  headers: Headers;
}

export interface CallbackResult {
  /** Our reference (`Payment.providerRef`). */
  ref: string;
  outcome: "paid" | "failed";
  /** Amount the gateway says was paid, integer PKR (null when it doesn't say). */
  amount: number | null;
  /** Gateway transaction id, for the seller's records. */
  gatewayTxnId?: string | null;
  /** Payload without secrets (stored in `Payment.raw`). */
  raw: Record<string, unknown>;
}

export interface PaymentGateway {
  name: GatewayName;
  /** Starts a hosted checkout for `amount` (integer PKR). */
  createCheckout(order: CheckoutOrder, amount: number): Promise<CheckoutResult>;
  /**
   * Verifies a callback's signature and reads the outcome. Throws `invalidCallback()` for bad
   * signatures; returns null for events that don't change a payment (e.g. other Stripe events).
   */
  verifyCallback(payload: CallbackPayload): Promise<CallbackResult | null>;
}

export const notConfigured = (what: string) =>
  new HttpError(503, `${what} isn't set up yet. Please choose another way to pay.`, { code: "NOT_CONFIGURED" });

export const invalidCallback = (message = "Invalid payment callback signature") => new HttpError(400, message, { code: "INVALID_SIGNATURE" });
