import type { NextRequest } from "next/server";

import { z } from "zod";

import { fail, ok, parseQuery, withApi } from "@/lib/api";
import { safeEqual } from "@/lib/crypto";
import { runMonthlyBilling } from "@/services/billing";
import { periodKeySchema } from "@/validators/admin";

/**
 * Monthly billing (safe to run daily): starts due plan changes, adds monthly charges, issues last
 * month's invoices on the 1st (idempotent), marks overdue invoices and expires invite links.
 * `?month=YYYY-MM` issues that (finished) month's invoices on any day — to catch up when the job
 * didn't run on the 1st. Already-billed sellers are skipped.
 * Auth: `Authorization: Bearer $CRON_SECRET`; GET for Vercel Cron.
 */
async function handler(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return fail(503, "CRON_SECRET is not set", { code: "CRON_NOT_CONFIGURED" });
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return fail(401, "Unauthorized", { code: "UNAUTHORIZED" });
  const { month } = parseQuery(req.nextUrl.searchParams, z.object({ month: periodKeySchema.optional() }));
  return ok(await runMonthlyBilling({ periodKey: month }));
}

export const POST = withApi(handler);
export const GET = withApi(handler);
