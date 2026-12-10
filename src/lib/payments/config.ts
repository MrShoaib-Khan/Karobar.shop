/**
 * Payment gateway configuration (env). Every gateway is optional:
 *
 * | Variable | Purpose |
 * |---|---|
 * | `PAYMENTS_MOCK` | `1` forces the mock gateway on, `0` off. Default: on outside production, off in production. |
 * | `PAYMENTS_MOCK_SECRET` | Signs mock callbacks (falls back to `JWT_SECRET`, then a dev constant). |
 * | `JAZZCASH_MERCHANT_ID`, `JAZZCASH_PASSWORD`, `JAZZCASH_INTEGRITY_SALT` | JazzCash hosted checkout (page redirection v1.1). All three switch it on. |
 * | `JAZZCASH_ENV` | `sandbox` (default) or `production`. `JAZZCASH_CHECKOUT_URL` overrides the form URL. |
 * | `EASYPAISA_STORE_ID`, `EASYPAISA_HASH_KEY` | Read but unused: the EasyPaisa merchant API isn't publicly documented, so the adapter answers NOT_CONFIGURED. |
 * | `STRIPE_SECRET_KEY` | Stripe Checkout (cards). The "Card" method is only offered when this is set. |
 * | `STRIPE_WEBHOOK_SECRET` | Verifies `Stripe-Signature` on `/api/webhooks/payments/stripe`. |
 * | `APP_URL` / `NEXT_PUBLIC_APP_URL` | Public base URL for return / callback links. |
 */
import type { GatewayMethod } from "@/validators/payments";

import type { GatewayName } from "./types";

const env = (key: string) => process.env[key]?.trim() || "";

export function mockGatewayAllowed(): boolean {
  const flag = env("PAYMENTS_MOCK");
  if (flag === "1" || flag === "true") return true;
  if (flag === "0" || flag === "false") return false;
  return process.env.NODE_ENV !== "production";
}

export function mockSecret(): string {
  return env("PAYMENTS_MOCK_SECRET") || env("JWT_SECRET") || "karobar-dev-mock-gateway-secret";
}

export interface JazzcashConfig {
  merchantId: string;
  password: string;
  integritySalt: string;
  checkoutUrl: string;
}

export const JAZZCASH_URLS = {
  sandbox: "https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/",
  production: "https://payments.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/",
} as const;

export function jazzcashConfig(): JazzcashConfig | null {
  const merchantId = env("JAZZCASH_MERCHANT_ID");
  const password = env("JAZZCASH_PASSWORD");
  const integritySalt = env("JAZZCASH_INTEGRITY_SALT");
  if (!merchantId || !password || !integritySalt) return null;
  const checkoutUrl = env("JAZZCASH_CHECKOUT_URL") || (env("JAZZCASH_ENV") === "production" ? JAZZCASH_URLS.production : JAZZCASH_URLS.sandbox);
  return { merchantId, password, integritySalt, checkoutUrl };
}

export interface StripeConfig {
  secretKey: string;
  webhookSecret: string | null;
}

export function stripeConfig(): StripeConfig | null {
  const secretKey = env("STRIPE_SECRET_KEY");
  return secretKey ? { secretKey, webhookSecret: env("STRIPE_WEBHOOK_SECRET") || null } : null;
}

export function stripeEnabled(): boolean {
  return stripeConfig() !== null;
}

/**
 * Which gateway handles an online payment for a method right now, or null when none can:
 * real credentials first, then the mock (dev only). EasyPaisa has no public API docs, so only
 * the mock can serve it; cards need Stripe.
 */
export function gatewayFor(method: GatewayMethod): GatewayName | null {
  if (method === "stripe") return stripeEnabled() ? "stripe" : null;
  if (method === "jazzcash" && jazzcashConfig()) return "jazzcash";
  return mockGatewayAllowed() ? "mock" : null;
}

/** Public base URL for links that leave the app (gateway return URLs). */
export function appBaseUrl(fallbackOrigin?: string | null): string {
  const fromEnv = env("APP_URL") || env("NEXT_PUBLIC_APP_URL");
  return (fromEnv || fallbackOrigin || "http://localhost:3000").replace(/\/+$/, "");
}
