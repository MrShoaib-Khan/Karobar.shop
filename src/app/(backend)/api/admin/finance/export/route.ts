import { z } from "zod";

import { parseQuery, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { currentPeriodKey, financeCsv } from "@/services/billing";
import { periodKeySchema } from "@/validators/admin";

/** CSV of revenue per seller for a month. */
export const GET = withApi(async (req) => {
  await requireAdmin(req);
  const { month } = parseQuery(req.nextUrl.searchParams, z.object({ month: periodKeySchema.optional() }));
  const periodKey = month ?? currentPeriodKey();
  const csv = await financeCsv(periodKey);
  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="karobar-finance-${periodKey}.csv"`, "cache-control": "no-store" },
  });
});
