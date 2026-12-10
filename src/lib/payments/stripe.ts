/**
 * Stripe Checkout over the public REST API with `fetch` (no SDK).
 * - createCheckout: `POST /v1/checkout/sessions` (form-encoded), returns the hosted page URL.
 * - verifyCallback: the `Stripe-Signature` webhook header (`t=…,v1=…`), HMAC-SHA256 of
 *   `"<t>.<raw body>"` with the endpoint's signing secret, 5-minute tolerance.
 * PKR is a two-decimal currency in Stripe, so amounts are sent in paisa.
 */
import { createHmac } from "node:crypto";

import { safeEqual } from "@/lib/crypto";

import { stripeConfig, type StripeConfig } from "./config";
import { invalidCallback, notConfigured, type CallbackPayload, type CallbackResult, type CheckoutOrder, type CheckoutResult, type PaymentGateway } from "./types";

export const STRIPE_API = "https://api.stripe.com/v1";
export const STRIPE_TOLERANCE_SECONDS = 300;

/** Body of the Checkout Session request (exported for tests). */
export function stripeCheckoutParams(order: CheckoutOrder, amount: number): URLSearchParams {
  const p = new URLSearchParams();
  p.set("mode", "payment");
  p.set("line_items[0][quantity]", "1");
  p.set("line_items[0][price_data][currency]", "pkr");
  p.set("line_items[0][price_data][unit_amount]", String(amount * 100));
  p.set("line_items[0][price_data][product_data][name]", `${order.businessName} — order ${order.orderNumber}`.slice(0, 250));
  p.set("client_reference_id", order.ref);
  p.set("metadata[payment_ref]", order.ref);
  p.set("metadata[order_number]", order.orderNumber);
  p.set("payment_intent_data[metadata][payment_ref]", order.ref);
  p.set("success_url", `${order.payPageUrl}?result=success`);
  p.set("cancel_url", `${order.payPageUrl}?result=cancelled`);
  if (order.customerEmail) p.set("customer_email", order.customerEmail);
  return p;
}

/** Verifies a `Stripe-Signature` header against the raw body. */
export function verifyStripeSignature(rawBody: string, header: string | null, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  if (!header) return false;
  const parts = header.split(",").map((s) => s.trim().split("=") as [string, string]);
  const t = parts.find(([k]) => k === "t")?.[1];
  const signatures = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !/^\d+$/.test(t) || signatures.length === 0) return false;
  if (Math.abs(nowSeconds - Number(t)) > STRIPE_TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`, "utf8").digest("hex");
  return signatures.some((s) => safeEqual(s, expected));
}

type StripeSession = {
  id?: string;
  client_reference_id?: string | null;
  metadata?: Record<string, string> | null;
  payment_status?: string;
  amount_total?: number | null;
  payment_intent?: string | null;
  url?: string | null;
};

export function createStripeGateway(config: StripeConfig | null = stripeConfig(), fetchImpl: typeof fetch = (...a) => fetch(...a)): PaymentGateway {
  return {
    name: "stripe",

    async createCheckout(order: CheckoutOrder, amount: number): Promise<CheckoutResult> {
      if (!config) throw notConfigured("Card payment");
      const res = await fetchImpl(`${STRIPE_API}/checkout/sessions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.secretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
          "Idempotency-Key": `checkout-${order.ref}`,
        },
        body: stripeCheckoutParams(order, amount).toString(),
      });
      const json = (await res.json().catch(() => ({}))) as StripeSession & { error?: { message?: string } };
      if (!res.ok || !json.url) {
        console.error("[payments] stripe checkout failed:", res.status, json.error?.message);
        throw notConfigured("Card payment");
      }
      return { redirectUrl: json.url, gatewayId: json.id ?? null };
    },

    async verifyCallback(payload: CallbackPayload): Promise<CallbackResult | null> {
      if (!config?.webhookSecret) throw notConfigured("Card payment webhook");
      if (!verifyStripeSignature(payload.body, payload.headers.get("stripe-signature"), config.webhookSecret)) throw invalidCallback();
      let event: { type?: string; data?: { object?: StripeSession } };
      try {
        event = JSON.parse(payload.body);
      } catch {
        throw invalidCallback("Invalid webhook body");
      }
      const session = event.data?.object;
      const ref = session?.client_reference_id || session?.metadata?.payment_ref || "";
      if (!session || !ref) return null;

      let outcome: "paid" | "failed" | null = null;
      if (event.type === "checkout.session.completed" && session.payment_status === "paid") outcome = "paid";
      if (event.type === "checkout.session.async_payment_succeeded") outcome = "paid";
      if (event.type === "checkout.session.async_payment_failed" || event.type === "checkout.session.expired") outcome = "failed";
      if (!outcome) return null;

      return {
        ref,
        outcome,
        amount: typeof session.amount_total === "number" ? Math.round(session.amount_total / 100) : null,
        gatewayTxnId: session.payment_intent ?? session.id ?? null,
        raw: { provider: "stripe", type: event.type, sessionId: session.id ?? null, paymentStatus: session.payment_status ?? null },
      };
    },
  };
}
