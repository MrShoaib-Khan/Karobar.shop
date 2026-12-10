import type { NextRequest } from "next/server";

import { fail, ok, withApi } from "@/lib/api";
import { safeEqual } from "@/lib/crypto";
import { sendDailyDigests } from "@/services/notifications";

/**
 * Daily email digest for sellers who turned it on (run once a day, e.g. 03:00 UTC = 08:00 PKT;
 * a second run the same day sends nothing). Auth: `Authorization: Bearer $CRON_SECRET`; GET for Vercel Cron.
 */
async function handler(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return fail(503, "CRON_SECRET is not set", { code: "CRON_NOT_CONFIGURED" });
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return fail(401, "Unauthorized", { code: "UNAUTHORIZED" });
  return ok(await sendDailyDigests());
}

export const POST = withApi(handler);
export const GET = withApi(handler);
