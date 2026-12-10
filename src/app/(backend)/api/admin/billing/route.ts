import { Types } from "mongoose";
import { z } from "zod";

import { ok, parseBody, parseQuery, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import Invoice from "@/models/Invoice";
import User from "@/models/User";
import { audit } from "@/services/admin";
import { computeAllBills, issueMonth, periodLabel, previousPeriodKey } from "@/services/billing";
import { billingRunSchema, periodKeySchema } from "@/validators/admin";

/** Preview of a month's billing for every seller: GET ?month=2026-11 (default last month). */
export const GET = withApi(async (req) => {
  await requireAdmin(req);
  const { month } = parseQuery(req.nextUrl.searchParams, z.object({ month: periodKeySchema.optional() }));
  const periodKey = month ?? previousPeriodKey();
  const [bills, invoices] = await Promise.all([computeAllBills(periodKey), Invoice.find({ periodKey, status: { $ne: "void" } }, { sellerId: 1, invoiceNumber: 1, total: 1, status: 1 }).lean()]);
  const invBy = new Map(invoices.map((i) => [i.sellerId.toString(), i]));
  const ids = [...new Set([...bills.keys(), ...invBy.keys()])];
  const users = await User.find({ _id: { $in: ids.map((i) => new Types.ObjectId(i)) }, role: "seller" }, { businessName: 1, fullName: 1 }).lean();
  const rows = users
    .map((u) => {
      const id = u._id.toString();
      const bill = bills.get(id);
      const inv = invBy.get(id);
      return { sellerId: id, businessName: u.businessName || u.fullName, total: bill?.total ?? 0, shippingMargin: bill?.usage.shippingMargin ?? 0, invoice: inv ? { id: inv._id.toString(), invoiceNumber: inv.invoiceNumber, total: inv.total, status: inv.status } : null };
    })
    .filter((r) => r.total > 0 || r.invoice)
    .sort((a, b) => b.total - a.total);
  const toIssue = rows.filter((r) => !r.invoice && r.total > 0);
  return ok({ periodKey, periodLabel: periodLabel(periodKey), rows, toIssue: { count: toIssue.length, total: toIssue.reduce((a, r) => a + r.total, 0) } });
});

/** Issues every unbilled seller's invoice for a finished month (same as the 1st-of-month cron). */
export const POST = withApi(async (req) => {
  const { adminId } = await requireAdmin(req);
  const { periodKey } = await parseBody(req, billingRunSchema);
  const result = await issueMonth(periodKey, { adminId });
  await audit(req, adminId, "billing.run", null, { periodKey, issued: result.issued, skipped: result.skipped });
  return ok(result);
});
