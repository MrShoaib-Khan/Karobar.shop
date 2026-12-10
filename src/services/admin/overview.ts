/** The admin home: sellers, platform orders, revenue this month, money owed and who needs attention. */
import { Types } from "mongoose";

import { connectDB } from "@/lib/db";
import AdminAuditLog, { type IAdminAuditLog } from "@/models/AdminAuditLog";
import Invoice from "@/models/Invoice";
import { Lead } from "@/models/Lead";
import { Order } from "@/models/Order";
import PricingPlan from "@/models/PricingPlan";
import { ReturnRequest } from "@/models/ReturnRequest";
import User from "@/models/User";
import { activateDuePlans, currentPeriodKey, getFinanceTrend, monthRevenue, outstandingBySeller, periodFromKey, periodLabel, previousPeriodKey } from "@/services/billing";

import { serializeAudit } from "./activity";

const DAY = 86_400_000;

export interface AttentionItem {
  sellerId: string;
  businessName: string;
  kind: "overdue" | "onboarding" | "deletion" | "dispute" | "plan_ending" | "suspended";
  text: string;
  amount?: number;
}

export async function getOverview(now = new Date()) {
  await connectDB();
  await activateDuePlans(now);
  const periodKey = currentPeriodKey(now);
  const month = periodFromKey(periodKey);
  const weekAgo = new Date(now.getTime() - 7 * DAY);
  const prevKey = previousPeriodKey(now);

  const [total, newThisMonth, loggedIn, orderedSellers, ordersThisMonth, gmv, revenue, owed, stuck, deletion, disputes, ending, prevInvoices, logs, trend] = await Promise.all([
    User.countDocuments({ role: "seller", deletedAt: null }),
    User.countDocuments({ role: "seller", deletedAt: null, createdAt: { $gte: month.start } }),
    User.find({ role: "seller", deletedAt: null, lastLoginAt: { $gte: weekAgo } }, { _id: 1 }).lean(),
    Order.distinct("sellerId", { createdAt: { $gte: weekAgo } }),
    Order.countDocuments({ createdAt: { $gte: month.start, $lt: month.end } }),
    Order.aggregate<{ gmv: number }>([{ $match: { createdAt: { $gte: month.start, $lt: month.end }, status: { $nin: ["cancelled", "returned"] } } }, { $group: { _id: null, gmv: { $sum: "$total" } } }]),
    monthRevenue(periodKey),
    outstandingBySeller(now),
    User.find({ role: "seller", deletedAt: null, isActive: true, "onboarding.completed": { $ne: true }, createdAt: { $lt: new Date(now.getTime() - 3 * DAY) } }, { businessName: 1, fullName: 1, onboarding: 1, createdAt: 1 }).limit(20).lean(),
    User.find({ role: "seller", deletedAt: null, deletionRequestedAt: { $ne: null } }, { businessName: 1, fullName: 1, deletionRequestedAt: 1 }).limit(20).lean(),
    ReturnRequest.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { status: "escalated" } }, { $group: { _id: "$sellerId", n: { $sum: 1 } } }]),
    PricingPlan.find({ isActive: true, planType: "custom", validUntil: { $gte: now, $lte: new Date(now.getTime() + 14 * DAY) } }, { sellerId: 1, validUntil: 1 }).lean(),
    Invoice.find({ periodKey: prevKey, status: { $ne: "void" } }, { total: 1 }).lean(),
    AdminAuditLog.find({}).sort({ at: -1 }).limit(6).lean<IAdminAuditLog[]>(),
    getFinanceTrend(periodKey, 6),
  ]);

  const active = new Set([...loggedIn.map((u) => u._id.toString()), ...orderedSellers.map((id: Types.ObjectId) => id.toString())]);
  const outstanding = [...owed.values()].reduce((a, b) => a + b.outstanding, 0);
  const overdue = [...owed.values()].reduce((a, b) => a + b.overdue, 0);

  // Who needs attention
  const needNames = new Set<string>([
    ...[...owed.entries()].filter(([, v]) => v.overdue > 0).map(([k]) => k),
    ...disputes.map((d) => d._id.toString()),
    ...ending.map((p) => p.sellerId.toString()),
  ]);
  const names = needNames.size
    ? new Map((await User.find({ _id: { $in: [...needNames].map((i) => new Types.ObjectId(i)) }, deletedAt: null }, { businessName: 1, fullName: 1 }).lean()).map((u) => [u._id.toString(), u.businessName || u.fullName]))
    : new Map<string, string>();
  const attention: AttentionItem[] = [];
  for (const [id, v] of owed) {
    if (v.overdue > 0 && names.has(id)) attention.push({ sellerId: id, businessName: names.get(id)!, kind: "overdue", text: v.overdueInvoices ? `${v.overdueInvoices} overdue ${v.overdueInvoices === 1 ? "invoice" : "invoices"}` : "Charge past due", amount: v.overdue });
  }
  for (const u of deletion) attention.push({ sellerId: u._id.toString(), businessName: u.businessName || u.fullName, kind: "deletion", text: "Asked to delete their account" });
  for (const d of disputes) if (names.has(d._id.toString())) attention.push({ sellerId: d._id.toString(), businessName: names.get(d._id.toString())!, kind: "dispute", text: `${d.n} escalated ${d.n === 1 ? "dispute" : "disputes"}` });
  for (const p of ending) if (names.has(p.sellerId.toString())) attention.push({ sellerId: p.sellerId.toString(), businessName: names.get(p.sellerId.toString())!, kind: "plan_ending", text: `Plan ends ${p.validUntil!.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Karachi" })}` });
  for (const u of stuck) {
    const days = Math.floor((now.getTime() - u.createdAt.getTime()) / DAY);
    attention.push({ sellerId: u._id.toString(), businessName: u.businessName || u.fullName, kind: "onboarding", text: `Setup stuck at “${u.onboarding?.step ?? "business"}” for ${days} days` });
  }
  const rank: Record<AttentionItem["kind"], number> = { overdue: 0, deletion: 1, dispute: 2, plan_ending: 3, suspended: 4, onboarding: 5 };
  attention.sort((a, b) => rank[a.kind] - rank[b.kind] || (b.amount ?? 0) - (a.amount ?? 0));

  return {
    periodKey,
    periodLabel: periodLabel(periodKey),
    sellers: { total, activeThisWeek: active.size, newThisMonth },
    orders: { thisMonth: ordersThisMonth, gmv: gmv[0]?.gmv ?? 0 },
    revenue: revenue.totals,
    money: { outstanding, overdue },
    lastMonth: { periodKey: prevKey, label: periodLabel(prevKey), invoices: prevInvoices.length, billed: prevInvoices.reduce((a, i) => a + i.total, 0) },
    attention,
    newLeads: await Lead.countDocuments({ status: "new" }),
    trend,
    recentActivity: await serializeAudit(logs),
  };
}
export type OverviewDTO = Awaited<ReturnType<typeof getOverview>>;
