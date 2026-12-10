import { NextResponse } from "next/server";

import { notFound, ok, withApi } from "@/lib/api";
import { clientIp } from "@/lib/auth";
import { appBaseUrl, type GatewayName } from "@/lib/payments";
import { enforceRateLimit } from "@/lib/rate-limit";
import { handleGatewayCallback } from "@/services/payments";

type Params = { provider: string };

const PROVIDERS: GatewayName[] = ["mock", "jazzcash", "stripe"];

/**
 * POST /api/webhooks/payments/:provider — gateway callbacks (signature-verified, idempotent).
 * - mock: JSON `{ ref, outcome, sig, amount }` from the dev "simulate" page → JSON
 * - jazzcash: the customer's browser POSTs the result form here (pp_ReturnURL) → 303 to the pay page
 * - stripe: webhook events (`Stripe-Signature`) → JSON
 */
export const POST = withApi<Params>(async (req, { params }) => {
  const { provider } = await params;
  if (!PROVIDERS.includes(provider as GatewayName)) throw notFound("Unknown payment provider");
  await enforceRateLimit(`payment-webhook:${provider}:ip:${clientIp(req)}`, 300, 60);
  const body = await req.text();
  const result = await handleGatewayCallback(provider as GatewayName, { body, headers: req.headers });
  if (provider === "jazzcash" && result.payPath) {
    const outcome = result.status === "failed" ? "failed" : "success";
    return NextResponse.redirect(`${appBaseUrl(req.nextUrl.origin)}${result.payPath}?result=${outcome}`, 303);
  }
  return ok({ status: result.status });
});
