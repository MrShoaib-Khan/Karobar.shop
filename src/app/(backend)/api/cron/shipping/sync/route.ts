import type { NextRequest } from "next/server";

import { fail, ok, withApi } from "@/lib/api";
import { safeEqual } from "@/lib/crypto";
import { syncShipments } from "@/services/shipping";

/**
 * Polls couriers for active shipments and applies status changes (also cancels bookings of
 * orders cancelled before pickup). Auth: `Authorization: Bearer $CRON_SECRET`; GET for Vercel Cron.
 */
async function handler(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return fail(503, "CRON_SECRET is not set", { code: "CRON_NOT_CONFIGURED" });
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return fail(401, "Unauthorized", { code: "UNAUTHORIZED" });
  return ok(await syncShipments());
}

export const POST = withApi(handler);
export const GET = withApi(handler);
