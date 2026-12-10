import { Types } from "mongoose";

import { ok, paginated, parseBody, parsePagination, parseQuery, withApi } from "@/lib/api";
import { escapeRegex } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import Invoice, { type IInvoice } from "@/models/Invoice";
import User from "@/models/User";
import { audit } from "@/services/admin";
import { issueInvoice, serializeInvoiceAdmin } from "@/services/billing";
import { invoiceIssueSchema, invoicesQuerySchema } from "@/validators/admin";

/** GET ?status=open|overdue|paid|void|all&sellerId=&periodKey=&search=(invoice no. or business) */
export const GET = withApi(async (req) => {
  await requireAdmin(req);
  const sp = req.nextUrl.searchParams;
  const page = parsePagination(sp);
  const { status = "all", sellerId, periodKey } = parseQuery(sp, invoicesQuerySchema.passthrough());
  const q: Record<string, unknown> = {};
  if (status === "open") q.status = { $in: ["issued", "partially_paid", "overdue"] };
  else if (status !== "all") q.status = status;
  if (sellerId) q.sellerId = new Types.ObjectId(sellerId);
  if (periodKey) q.periodKey = periodKey;
  if (page.search) {
    const re = new RegExp(escapeRegex(page.search), "i");
    const sellers = await User.find({ role: "seller", $or: [{ businessName: re }, { fullName: re }] }, { _id: 1 }).limit(200).lean();
    q.$or = [{ invoiceNumber: re }, { sellerId: { $in: sellers.map((s) => s._id) } }];
  }
  const [rows, total, open] = await Promise.all([
    Invoice.find(q).sort({ issuedAt: -1, createdAt: -1 }).skip(page.skip).limit(page.limit).lean<IInvoice[]>(),
    Invoice.countDocuments(q),
    Invoice.aggregate<{ _id: string; n: number; due: number }>([
      { $match: { status: { $in: ["issued", "partially_paid", "overdue"] } } },
      { $group: { _id: "$status", n: { $sum: 1 }, due: { $sum: { $subtract: ["$total", "$amountPaid"] } } } },
    ]),
  ]);
  const sellers = await User.find({ _id: { $in: [...new Set(rows.map((r) => r.sellerId.toString()))].map((i) => new Types.ObjectId(i)) } }, { businessName: 1, fullName: 1 }).lean();
  const names = new Map(sellers.map((s) => [s._id.toString(), s.businessName || s.fullName]));
  const items = rows.map((r) => ({ ...serializeInvoiceAdmin(r), businessName: names.get(r.sellerId.toString()) ?? "Seller" }));
  const overdue = open.find((o) => o._id === "overdue");
  return ok({
    ...paginated(items, total, page),
    summary: { openCount: open.reduce((a, o) => a + o.n, 0), openAmount: open.reduce((a, o) => a + o.due, 0), overdueCount: overdue?.n ?? 0, overdueAmount: overdue?.due ?? 0 },
  });
});

/** Issues one seller's invoice for a finished month. */
export const POST = withApi(async (req) => {
  const { adminId } = await requireAdmin(req);
  const { sellerId, periodKey } = await parseBody(req, invoiceIssueSchema);
  const invoice = await issueInvoice(new Types.ObjectId(sellerId), periodKey, { adminId });
  await audit(req, adminId, "invoice.issue", invoice.sellerId, { invoiceId: invoice._id.toString(), invoiceNumber: invoice.invoiceNumber, periodKey, total: invoice.total });
  return ok(serializeInvoiceAdmin(invoice), 201);
});
