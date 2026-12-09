import type { NextRequest } from "next/server";

import { fail, ok, withApi } from "@/lib/api";
import { safeEqual } from "@/lib/crypto";
import { retryDueMessages } from "@/services/channels/outbound";

/**
 * Retries failed outbound messages whose backoff has passed.
 * Auth: `Authorization: Bearer $CRON_SECRET` (what Vercel Cron sends). GET is accepted too for Vercel Cron.
 */
async function handler(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return fail(503, "CRON_SECRET is not set", { code: "CRON_NOT_CONFIGURED" });
  const header = req.headers.get("authorization") ?? "";
  if (!safeEqual(header, `Bearer ${secret}`)) return fail(401, "Unauthorized", { code: "UNAUTHORIZED" });
  return ok(await retryDueMessages());
}

export const POST = withApi(handler);
export const GET = withApi(handler);
