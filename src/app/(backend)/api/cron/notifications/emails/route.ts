import type { NextRequest } from "next/server";

import { fail, ok, withApi } from "@/lib/api";
import { safeEqual } from "@/lib/crypto";
import { flushEmailOutbox } from "@/services/notifications";

/**
 * Email outbox: sends alert emails (new order, failed delivery, payment received… per the seller's
 * preferences) for notifications created inside other modules' transactions. Run every few minutes.
 * Auth: `Authorization: Bearer $CRON_SECRET`; GET for Vercel Cron.
 */
async function handler(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return fail(503, "CRON_SECRET is not set", { code: "CRON_NOT_CONFIGURED" });
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return fail(401, "Unauthorized", { code: "UNAUTHORIZED" });
  return ok(await flushEmailOutbox());
}

export const POST = withApi(handler);
export const GET = withApi(handler);
