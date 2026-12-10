import type { NextRequest } from "next/server";

import { COURIERS, type Courier } from "@/constants/couriers";
import { fail, ok, withApi } from "@/lib/api";
import { safeEqual } from "@/lib/crypto";
import { courierWebhookSecret, parseCourierWebhook } from "@/lib/couriers";
import { enforceRateLimit } from "@/lib/rate-limit";
import { handleCourierEvents } from "@/services/shipping";

/**
 * POST /api/webhooks/couriers/:courier — courier tracking updates.
 * Auth: the courier's secret (COURIER_WEBHOOK_SECRET_<COURIER> or COURIER_WEBHOOK_SECRET) in the
 * `x-webhook-secret` header, `Authorization: Bearer <secret>`, or `?secret=` (for couriers that
 * only let you set a URL). Replays are harmless: events are de-duplicated per shipment.
 */
export const POST = withApi<{ courier: string }>(async (req: NextRequest, { params }) => {
  const { courier } = await params;
  if (!(COURIERS as readonly string[]).includes(courier)) return fail(404, "Unknown courier", { code: "NOT_FOUND" });
  const secret = courierWebhookSecret(courier);
  if (!secret) return fail(503, "Webhooks for this courier are not configured", { code: "WEBHOOK_NOT_CONFIGURED" });
  const given = req.headers.get("x-webhook-secret") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? req.nextUrl.searchParams.get("secret") ?? "";
  if (!safeEqual(given, secret)) return fail(401, "Invalid webhook secret", { code: "INVALID_SECRET" });
  await enforceRateLimit(`courier-webhook:${courier}`, 600, 60);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, "Body must be JSON", { code: "INVALID_JSON" });
  }
  const events = parseCourierWebhook(courier as Courier, body);
  return ok(await handleCourierEvents(courier as Courier, events, "webhook"));
});
