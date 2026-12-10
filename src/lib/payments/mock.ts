/**
 * Mock gateway (default outside production). Checkout sends the customer to
 * `/pay/<token>/mock?ref=…&sig=…`, a dev page with "Simulate success / failure" buttons that
 * post `{ ref, outcome, sig }` to `/api/webhooks/payments/mock`. `sig` is an HMAC of the ref,
 * issued only by `createCheckout`, so a callback for a ref we never issued is rejected.
 */
import { createHmac } from "node:crypto";

import { safeEqual } from "@/lib/crypto";

import { mockGatewayAllowed, mockSecret } from "./config";
import { invalidCallback, notConfigured, type CallbackPayload, type CallbackResult, type CheckoutOrder, type CheckoutResult, type PaymentGateway } from "./types";

export function mockSignature(ref: string): string {
  return createHmac("sha256", mockSecret()).update(`mock-checkout:${ref}`).digest("hex");
}

export const mockGateway: PaymentGateway = {
  name: "mock",

  async createCheckout(order: CheckoutOrder, amount: number): Promise<CheckoutResult> {
    if (!mockGatewayAllowed()) throw notConfigured("Online payment");
    const url = new URL(`${order.payPageUrl}/mock`);
    url.searchParams.set("ref", order.ref);
    url.searchParams.set("amount", String(amount));
    url.searchParams.set("sig", mockSignature(order.ref));
    return { redirectUrl: url.toString(), gatewayId: `mock_${order.ref}` };
  },

  async verifyCallback(payload: CallbackPayload): Promise<CallbackResult> {
    if (!mockGatewayAllowed()) throw notConfigured("Online payment");
    let body: { ref?: unknown; outcome?: unknown; sig?: unknown; amount?: unknown };
    try {
      body = JSON.parse(payload.body);
    } catch {
      throw invalidCallback("Invalid mock callback");
    }
    const ref = typeof body.ref === "string" ? body.ref : "";
    const sig = typeof body.sig === "string" ? body.sig : "";
    if (!ref || !sig || !safeEqual(sig, mockSignature(ref))) throw invalidCallback();
    if (body.outcome !== "paid" && body.outcome !== "failed") throw invalidCallback("Unknown outcome");
    const amount = Number(body.amount);
    return {
      ref,
      outcome: body.outcome,
      amount: Number.isInteger(amount) && amount > 0 ? amount : null,
      gatewayTxnId: `MOCK-${ref.slice(-8).toUpperCase()}`,
      raw: { provider: "mock", outcome: body.outcome },
    };
  },
};
