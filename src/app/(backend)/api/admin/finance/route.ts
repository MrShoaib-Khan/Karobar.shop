import { z } from "zod";

import { ok, parseQuery, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { currentPeriodKey, getFinance, getFinanceTrend, paymentInstructions } from "@/services/billing";
import { periodKeySchema } from "@/validators/admin";

/** GET ?month=2026-12 (default this month) → totals, per-seller rows and a 6-month trend. */
export const GET = withApi(async (req) => {
  await requireAdmin(req);
  const { month } = parseQuery(req.nextUrl.searchParams, z.object({ month: periodKeySchema.optional() }));
  const periodKey = month ?? currentPeriodKey();
  const [finance, trend] = await Promise.all([getFinance(periodKey), getFinanceTrend(periodKey, 6)]);
  return ok({ ...finance, trend, howToPay: paymentInstructions() });
});
