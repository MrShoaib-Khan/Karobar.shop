import { Types } from "mongoose";

import { ok, paginated, parseBody, parsePagination, parseQuery, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import Charge, { type ICharge } from "@/models/Charge";
import User from "@/models/User";
import { audit } from "@/services/admin";
import { createCharge, serializeCharge, serializeCharges } from "@/services/billing";
import { chargeCreateSchema, chargesQuerySchema } from "@/validators/admin";

/** GET ?status=pending|overdue|paid|waived|cancelled|repeating|all&sellerId=&page= */
export const GET = withApi(async (req) => {
  await requireAdmin(req);
  const sp = req.nextUrl.searchParams;
  const page = parsePagination(sp);
  const { status = "pending", sellerId } = parseQuery(sp, chargesQuerySchema.passthrough());
  const now = new Date();
  const q: Record<string, unknown> = {};
  if (sellerId) q.sellerId = new Types.ObjectId(sellerId);
  if (status === "overdue") Object.assign(q, { status: "pending", invoiceId: null, dueDate: { $lt: now } });
  else if (status === "repeating") Object.assign(q, { frequency: "monthly", parentChargeId: null, recurringActive: true });
  else if (status !== "all") q.status = status;
  const [rows, total, pendingSum] = await Promise.all([
    Charge.find(q).sort(status === "pending" || status === "overdue" ? { dueDate: 1, createdAt: -1 } : { createdAt: -1 }).skip(page.skip).limit(page.limit).lean<ICharge[]>(),
    Charge.countDocuments(q),
    Charge.aggregate<{ n: number; amount: number }>([{ $match: { status: "pending" } }, { $group: { _id: null, n: { $sum: 1 }, amount: { $sum: "$amount" } } }]),
  ]);
  const sellers = await User.find({ _id: { $in: [...new Set(rows.map((r) => r.sellerId.toString()))].map((i) => new Types.ObjectId(i)) } }, { businessName: 1, fullName: 1 }).lean();
  const names = new Map(sellers.map((s) => [s._id.toString(), s.businessName || s.fullName]));
  const items = (await serializeCharges(rows, now)).map((c) => ({ ...c, businessName: names.get(c.sellerId) ?? "Seller" }));
  return ok({ ...paginated(items, total, page), pending: { count: pendingSum[0]?.n ?? 0, amount: pendingSum[0]?.amount ?? 0 } });
});

/** Adds a one-off or monthly charge to a seller. */
export const POST = withApi(async (req) => {
  const { adminId } = await requireAdmin(req);
  const input = await parseBody(req, chargeCreateSchema);
  const sellerId = new Types.ObjectId(input.sellerId);
  const charge = await createCharge(sellerId, { description: input.description, amount: input.amount, dueDate: input.dueDate, frequency: input.frequency, notes: input.notes }, adminId);
  await audit(req, adminId, "charge.create", sellerId, { chargeId: charge._id.toString(), description: charge.description, amount: charge.amount, frequency: charge.frequency, dueDate: charge.dueDate?.toISOString() ?? null });
  return ok(serializeCharge(charge), 201);
});
