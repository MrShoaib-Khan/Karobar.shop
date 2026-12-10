/**
 * Shared Meta webhook handlers (WhatsApp Cloud API and Instagram messaging).
 * GET: Meta's verification handshake. POST: signature check on the raw body, parse, answer 200
 * right away and process the events after the response (`after()`), so Meta never times out.
 */
import { after, type NextRequest } from "next/server";

import { fail, ok } from "@/lib/api";
import { clientIp } from "@/lib/auth";
import { getWebhookAdapter } from "@/lib/channels";
import { metaAppSecret } from "@/lib/channels/config";
import type { ChannelType } from "@/constants/channels";
import { handleInboundEvents } from "@/services/channels/inbound";
import { rateLimit } from "@/lib/rate-limit";

/** Runs `task` after the response is sent; outside a request scope (tests, scripts) it runs inline. */
export async function runAfterResponse(task: () => Promise<unknown>): Promise<void> {
  const safe = () =>
    task().catch((error) => {
      console.error("[webhooks] background processing failed:", error);
    });
  try {
    after(safe);
  } catch {
    await safe();
  }
}

export function webhookHandlers(type: ChannelType) {
  const adapter = getWebhookAdapter(type);

  async function GET(req: NextRequest) {
    const p = req.nextUrl.searchParams;
    const challenge = adapter.verifyWebhook?.({ mode: p.get("hub.mode"), token: p.get("hub.verify_token"), challenge: p.get("hub.challenge") }) ?? null;
    if (challenge === null) return new Response("Forbidden", { status: 403, headers: { "content-type": "text/plain" } });
    return new Response(challenge, { status: 200, headers: { "content-type": "text/plain" } });
  }

  async function POST(req: NextRequest) {
    if (!metaAppSecret()) return fail(503, "Webhooks are not configured on this server", { code: "META_NOT_CONFIGURED" });
    // Generous per-IP cap (Meta delivers from a pool of IPs and retries a 429 later).
    const limit = await rateLimit(`meta-webhook:${type}:ip:${clientIp(req)}`, 600, 60);
    if (!limit.allowed) return fail(429, "Too many requests", { code: "RATE_LIMITED", headers: { "Retry-After": "60" } });
    const raw = Buffer.from(await req.arrayBuffer());
    if (!adapter.verifySignature(raw, req.headers)) return fail(401, "Invalid signature", { code: "INVALID_SIGNATURE" });

    let body: unknown;
    try {
      body = JSON.parse(raw.toString("utf8"));
    } catch {
      return fail(400, "Body must be JSON", { code: "INVALID_JSON" });
    }
    const events = adapter.parseWebhook(body);
    if (events.length) await runAfterResponse(() => handleInboundEvents(events));
    return ok({ received: events.length });
  }

  return { GET, POST };
}
