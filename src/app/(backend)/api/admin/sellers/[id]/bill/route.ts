import { ok, parseQuery, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { notFound } from "@/lib/api/errors";
import User from "@/models/User";
import { computeSellerBill, currentPeriodKey, periodLabel } from "@/services/billing";
import { periodKeySchema } from "@/validators/admin";
import { z } from "zod";

/** Invoice preview for a month (default: this month so far). Nothing is saved. */
export const GET = withApi<{ id: string }>(async (req, { params }) => {
  await requireAdmin(req);
  const sellerId = toObjectId((await params).id, "Seller");
  const { month } = parseQuery(req.nextUrl.searchParams, z.object({ month: periodKeySchema.optional() }));
  if (!(await User.exists({ _id: sellerId, role: "seller" }))) throw notFound("Seller not found");
  const periodKey = month ?? currentPeriodKey();
  const bill = await computeSellerBill(sellerId, periodKey);
  return ok({ ...bill, periodLabel: periodLabel(periodKey), lines: bill.lines.map((l) => ({ ...l, chargeId: l.chargeId?.toString() ?? null })) });
});
