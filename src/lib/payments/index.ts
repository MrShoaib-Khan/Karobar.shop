/**
 * Payment gateway adapters (PLAN D3): one interface — `createCheckout(order, amount)` →
 * `{ redirectUrl | formPost }`, `verifyCallback(payload)` — with real JazzCash and Stripe clients
 * written from their public docs, a mock for development, and NOT_CONFIGURED otherwise.
 * Env vars are documented in `./config.ts`.
 */
import { createJazzcashGateway } from "./jazzcash";
import { easypaisaGateway } from "./easypaisa";
import { mockGateway } from "./mock";
import { createStripeGateway } from "./stripe";
import type { GatewayName, PaymentGateway } from "./types";

export * from "./types";
export { appBaseUrl, gatewayFor, mockGatewayAllowed, stripeEnabled } from "./config";
export { mockSignature } from "./mock";

export function getGateway(name: GatewayName): PaymentGateway {
  switch (name) {
    case "mock":
      return mockGateway;
    case "jazzcash":
      return createJazzcashGateway();
    case "easypaisa":
      return easypaisaGateway;
    case "stripe":
      return createStripeGateway();
  }
}
