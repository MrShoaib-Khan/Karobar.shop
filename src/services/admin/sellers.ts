/** Admin view of sellers: list with stats, quick-switcher search, detail and account actions. */
import { Types } from "mongoose";

import { escapeRegex } from "@/lib/api";
import { conflict, notFound } from "@/lib/api/errors";
import { connectDB } from "@/lib/db";
import AdminAuditLog from "@/models/AdminAuditLog";
import Charge, { type ICharge } from "@/models/Charge";
import { Channel } from "@/models/Channel";
import Invoice, { type IInvoice } from "@/models/Invoice";
import { Order } from "@/models/Order";
import PricingPlan from "@/models/PricingPlan";
import { Product } from "@/models/Product";
import User, { type IUser } from "@/models/User";
import {
  activateDuePlans,
  computeSellerBill,
  currentPeriodKey,
  outstandingBySeller,
  planAt,
  planHistory,
  serializeCharges,
  serializeInvoiceAdmin,
  termsOf,
  type PlanVersion,
} from "@/services/billing";

import { serializeAudit } from "./activity";

const DAY = 86_400_000;

export type SellerStatus = "active" | "suspended" | "deletion_requested" | "deleted" | "inactive";

export function sellerStatus(u: Pick<IUser, "isActive" | "suspendedAt" | "deletionRequestedAt" | "deletedAt">): SellerStatus {
  if (u.deletedAt) return "deleted";
  if (u.suspendedAt) return "suspended";
  if (u.deletionRequestedAt) return "deletion_requested";
  return u.isActive ? "active" : "inactive";
}

type SellerRow = Pick<
  IUser,
  "_id" | "fullName" | "businessName" | "email" | "phoneNumber" | "businessProfile" | "isActive" | "suspendedAt" | "deletionRequestedAt" | "deletedAt" | "onboarding" | "createdAt" | "lastLoginAt"
>;
const ROW_FIELDS = "fullName businessName email phoneNumber businessProfile.city businessProfile.category isActive suspendedAt deletionRequestedAt deletedAt onboarding createdAt lastLoginAt";

/** Mongo filter for a free-text search over business, name, phone, email and city. */
export function sellerSearchFilter(search: string): Record<string, unknown> {
  const re = new RegExp(escapeRegex(search.trim()), "i");
  const or: Record<string, unknown>[] = [{ businessName: re }, { fullName: re }, { email: re }, { "businessProfile.city": re }];
  const digits = search.replace(/\D/g, "");
  if (digits.length >= 3) or.push({ phoneNumber: new RegExp(escapeRegex(digits.replace(/^(92|0)/, ""))) });
  return { $or: or };
}

/** Sellers with an active custom plan right now. */
async function customPlanSellerIds(): Promise<Types.ObjectId[]> {
  return (await PricingPlan.find({ isActive: true, planType: "custom" }, { sellerId: 1 }).lean()).map((p) => p.sellerId);
}

/** Orders + GMV over the last 30 days per seller (GMV = non-cancelled, non-returned order totals). */
async function stats30d(ids: Types.ObjectId[], now: Date) {
  const rows = await Order.aggregate<{ _id: Types.ObjectId; orders: number; gmv: number }>([
    { $match: { sellerId: { $in: ids }, createdAt: { $gte: new Date(now.getTime() - 30 * DAY) }, status: { $ne: "cancelled" } } },
    { $group: { _id: "$sellerId", orders: { $sum: 1 }, gmv: { $sum: { $cond: [{ $eq: ["$status", "returned"] }, 0, "$total"] } } } },
  ]);
  return new Map(rows.map((r) => [r._id.toString(), { orders: r.orders, gmv: r.gmv }]));
}

export interface SellerListItem {
  id: string;
  businessName: string;
  fullName: string;
  email: string | null;
  phone: string;
  city: string;
  status: SellerStatus;
  onboardingDone: boolean;
  planType: "free" | "custom";
  orders30d: number;
  gmv30d: number;
  balanceDue: number;
  overdue: number;
  createdAt: string;
  lastLoginAt: string | null;
}

export async function listSellers(
  filters: { search?: string; plan?: "free" | "custom"; status?: string; onboarding?: "done" | "pending"; overdue?: string; sort?: string; page: number; limit: number; skip: number },
  now = new Date()
) {
  await connectDB();
  await activateDuePlans(now);
  const and: Record<string, unknown>[] = [{ role: "seller" }];
  if (filters.search) and.push(sellerSearchFilter(filters.search));
  if (filters.status === "active") and.push({ isActive: true, deletedAt: null });
  if (filters.status === "suspended") and.push({ suspendedAt: { $ne: null }, deletedAt: null });
  if (filters.status === "deletion_requested") and.push({ deletionRequestedAt: { $ne: null }, deletedAt: null });
  if (filters.status === "deleted") and.push({ deletedAt: { $ne: null } });
  if (!filters.status) and.push({ deletedAt: null });
  if (filters.onboarding === "done") and.push({ "onboarding.completed": true });
  if (filters.onboarding === "pending") and.push({ "onboarding.completed": { $ne: true } });
  if (filters.plan) {
    const custom = await customPlanSellerIds();
    and.push({ _id: filters.plan === "custom" ? { $in: custom } : { $nin: custom } });
  }
  const owed = await outstandingBySeller(now);
  if (filters.overdue) {
    const ids = [...owed.entries()].filter(([, v]) => v.overdue > 0).map(([k]) => new Types.ObjectId(k));
    and.push({ _id: { $in: ids } });
  }

  const users = await User.find({ $and: and }).select(ROW_FIELDS).lean<SellerRow[]>();
  const ids = users.map((u) => u._id);
  const [stats, custom] = await Promise.all([stats30d(ids, now), customPlanSellerIds()]);
  const customSet = new Set(custom.map((c) => c.toString()));

  const items: SellerListItem[] = users.map((u) => {
    const id = u._id.toString();
    const s = stats.get(id);
    const o = owed.get(id);
    return {
      id,
      businessName: u.businessName || u.fullName,
      fullName: u.fullName,
      email: u.email ?? null,
      phone: u.phoneNumber,
      city: u.businessProfile?.city ?? "",
      status: sellerStatus(u),
      onboardingDone: Boolean(u.onboarding?.completed),
      planType: customSet.has(id) ? "custom" : "free",
      orders30d: s?.orders ?? 0,
      gmv30d: s?.gmv ?? 0,
      balanceDue: o?.outstanding ?? 0,
      overdue: o?.overdue ?? 0,
      createdAt: u.createdAt.toISOString(),
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    };
  });
  const sorters: Record<string, (a: SellerListItem, b: SellerListItem) => number> = {
    recent: (a, b) => b.createdAt.localeCompare(a.createdAt),
    name: (a, b) => a.businessName.localeCompare(b.businessName),
    gmv: (a, b) => b.gmv30d - a.gmv30d,
    orders: (a, b) => b.orders30d - a.orders30d,
    balance: (a, b) => b.balanceDue - a.balanceDue,
  };
  items.sort(sorters[filters.sort ?? "recent"] ?? sorters.recent);
  return { items: items.slice(filters.skip, filters.skip + filters.limit), total: items.length };
}

export interface SwitcherItem {
  id: string;
  businessName: string;
  fullName: string;
  phone: string;
  email: string | null;
  city: string;
  status: SellerStatus;
}

const switcherItem = (u: SellerRow): SwitcherItem => ({
  id: u._id.toString(),
  businessName: u.businessName || u.fullName,
  fullName: u.fullName,
  phone: u.phoneNumber,
  email: u.email ?? null,
  city: u.businessProfile?.city ?? "",
  status: sellerStatus(u),
});

/** Quick switcher: matches (active first), or with no query the sellers this admin opened last. */
export async function searchSellers(query: string, adminId: Types.ObjectId, limit = 8): Promise<{ recent: boolean; items: SwitcherItem[] }> {
  await connectDB();
  if (!query.trim()) {
    const logs = await AdminAuditLog.find({ adminId, action: "impersonation.start", targetSellerId: { $ne: null } }, { targetSellerId: 1 }).sort({ at: -1 }).limit(40).lean();
    const ids: Types.ObjectId[] = [];
    for (const l of logs) if (l.targetSellerId && !ids.some((i) => i.equals(l.targetSellerId!))) ids.push(l.targetSellerId);
    const recent = await User.find({ _id: { $in: ids.slice(0, limit) }, role: "seller", deletedAt: null }).select(ROW_FIELDS).lean<SellerRow[]>();
    const order = new Map(ids.map((id, i) => [id.toString(), i]));
    recent.sort((a, b) => order.get(a._id.toString())! - order.get(b._id.toString())!);
    if (recent.length < limit) {
      const more = await User.find({ role: "seller", deletedAt: null, _id: { $nin: recent.map((r) => r._id) } })
        .select(ROW_FIELDS)
        .sort({ lastLoginAt: -1, createdAt: -1 })
        .limit(limit - recent.length)
        .lean<SellerRow[]>();
      recent.push(...more);
    }
    return { recent: true, items: recent.map(switcherItem) };
  }
  const rows = await User.find({ role: "seller", deletedAt: null, ...sellerSearchFilter(query) })
    .select(ROW_FIELDS)
    .sort({ isActive: -1, businessName: 1 })
    .limit(limit)
    .lean<SellerRow[]>();
  return { recent: false, items: rows.map(switcherItem) };
}

function planDTO(p: PlanVersion | null, now: Date) {
  if (!p) return null;
  return {
    id: p._id.toString(),
    version: p.version ?? 1,
    ...termsOf(p),
    notes: p.notes ?? null,
    agreedAt: p.agreedAt?.toISOString() ?? null,
    validFrom: p.validFrom.toISOString(),
    validUntil: p.validUntil?.toISOString() ?? null,
    scheduled: Boolean(p.scheduled),
    cancelledAt: p.cancelledAt?.toISOString() ?? null,
    changeNote: p.changeNote ?? null,
    current: !p.cancelledAt && p.validFrom <= now && (!p.validUntil || p.validUntil > now),
    createdAt: p.createdAt?.toISOString() ?? null,
  };
}
export type PlanDTO = NonNullable<ReturnType<typeof planDTO>>;

export async function getSellerPlans(sellerId: Types.ObjectId, now = new Date()) {
  await activateDuePlans(now, sellerId);
  const history = await planHistory(sellerId);
  const current = planAt(history, now);
  const upcoming = history.find((p) => p.scheduled && !p.cancelledAt && p.validFrom > now) ?? null;
  return { current: planDTO(current, now), upcoming: planDTO(upcoming, now), history: history.map((p) => planDTO(p, now)!) };
}

export async function getSellerDetail(sellerId: Types.ObjectId, now = new Date()) {
  await connectDB();
  const user = await User.findOne({ _id: sellerId, role: "seller" }).lean<IUser>();
  if (!user) throw notFound("Seller not found");
  const periodKey = currentPeriodKey(now);
  const [plans, bill, invoices, charges, owed, logs, monthOrders, products, channels, allTime] = await Promise.all([
    getSellerPlans(sellerId, now),
    computeSellerBill(sellerId, periodKey),
    Invoice.find({ sellerId }).sort({ periodKey: -1, createdAt: -1 }).limit(36).lean<IInvoice[]>(),
    Charge.find({ sellerId }).sort({ createdAt: -1 }).limit(60).lean<ICharge[]>(),
    outstandingBySeller(now),
    AdminAuditLog.find({ targetSellerId: sellerId }).sort({ at: -1 }).limit(60).lean(),
    Order.countDocuments({ sellerId, createdAt: { $gte: new Date(now.getTime() - 30 * DAY) } }),
    Product.countDocuments({ sellerId }),
    Channel.find({ sellerId }, { type: 1, status: 1 }).lean(),
    Order.aggregate<{ orders: number; gmv: number }>([{ $match: { sellerId, status: { $nin: ["cancelled", "returned"] } } }, { $group: { _id: null, orders: { $sum: 1 }, gmv: { $sum: "$total" } } }]),
  ]);
  const activity = await serializeAudit(logs);
  const payments = [
    ...invoices.flatMap((i) => (i.payments ?? []).map((p) => ({ at: p.at.toISOString(), amount: p.amount, method: p.method, reference: p.reference ?? null, what: i.invoiceNumber }))),
    ...charges.filter((c) => c.status === "paid" && !c.invoiceId).map((c) => ({ at: (c.paidAt ?? c.updatedAt).toISOString(), amount: c.amount, method: c.method ?? "", reference: c.reference ?? null, what: c.description })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const o = owed.get(sellerId.toString());
  return {
    seller: {
      id: user._id.toString(),
      businessName: user.businessName || user.fullName,
      fullName: user.fullName,
      email: user.email ?? null,
      phone: user.phoneNumber,
      city: user.businessProfile?.city ?? "",
      address: user.businessProfile?.address ?? "",
      category: user.businessProfile?.category ?? "",
      status: sellerStatus(user),
      suspendedAt: user.suspendedAt?.toISOString() ?? null,
      suspendedReason: user.suspendedReason ?? null,
      deletionRequestedAt: user.deletionRequestedAt?.toISOString() ?? null,
      deletionReason: user.deletionReason ?? null,
      deletedAt: user.deletedAt?.toISOString() ?? null,
      onboarding: { step: user.onboarding?.step ?? "business", completed: Boolean(user.onboarding?.completed) },
      createdAt: user.createdAt.toISOString(),
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
      invited: Boolean(user.inviteId),
    },
    plans,
    usage: {
      periodKey,
      ...bill.usage,
      revenue: bill.revenue,
      estimate: bill.total,
      lines: bill.lines.map((l) => ({ type: l.type, description: l.description, amount: l.amount })),
      orders30d: monthOrders,
      products,
      channels: channels.map((c) => ({ type: c.type, status: c.status })),
      allTimeOrders: allTime[0]?.orders ?? 0,
      allTimeGmv: allTime[0]?.gmv ?? 0,
    },
    balance: { outstanding: o?.outstanding ?? 0, overdue: o?.overdue ?? 0 },
    invoices: invoices.map(serializeInvoiceAdmin),
    charges: await serializeCharges(charges, now),
    payments,
    activity: activity.filter((a) => a.action !== "seller.note"),
    notes: activity.filter((a) => a.action === "seller.note").map((a) => ({ id: a.id, at: a.at, adminName: a.adminName, text: String((a.details as { text?: string } | null)?.text ?? "") })),
  };
}
export type SellerDetailDTO = Awaited<ReturnType<typeof getSellerDetail>>;

async function loadSeller(sellerId: Types.ObjectId) {
  const user = await User.findOne({ _id: sellerId, role: "seller" }).lean<IUser>();
  if (!user) throw notFound("Seller not found");
  if (user.deletedAt) throw conflict("This account was deleted.", "SELLER_DELETED");
  return user;
}

export async function suspendSeller(sellerId: Types.ObjectId, reason: string) {
  await connectDB();
  const user = await loadSeller(sellerId);
  if (user.suspendedAt) throw conflict("This seller is already suspended.", "ALREADY_SUSPENDED");
  await User.updateOne({ _id: sellerId }, { $set: { isActive: false, suspendedAt: new Date(), suspendedReason: reason } });
  return { before: { status: sellerStatus(user) }, after: { status: "suspended" as const } };
}

export async function reactivateSeller(sellerId: Types.ObjectId) {
  await connectDB();
  const user = await loadSeller(sellerId);
  if (!user.suspendedAt && user.isActive) throw conflict("This seller is already active.", "ALREADY_ACTIVE");
  // Reactivating also clears a pending deletion request (the seller changed their mind).
  await User.updateOne({ _id: sellerId }, { $set: { isActive: true, suspendedAt: null, suspendedReason: null, deletionRequestedAt: null, deletionReason: null } });
  return { before: { status: sellerStatus(user) }, after: { status: "active" as const } };
}

export async function resetOnboarding(sellerId: Types.ObjectId) {
  await connectDB();
  const user = await loadSeller(sellerId);
  await User.updateOne({ _id: sellerId }, { $set: { "onboarding.step": "business", "onboarding.completed": false, "onboarding.completedAt": null } });
  return { before: { step: user.onboarding?.step, completed: user.onboarding?.completed }, after: { step: "business", completed: false } };
}

export async function sellerContact(sellerId: Types.ObjectId) {
  await connectDB();
  const user = await loadSeller(sellerId);
  return { phone: user.phoneNumber, email: user.email ?? null, businessName: user.businessName || user.fullName };
}
