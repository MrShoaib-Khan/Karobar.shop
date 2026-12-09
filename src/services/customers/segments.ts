/**
 * Customer segments — the single place the rule lives. `customerSegment()` labels one customer;
 * `segmentFilter()` is the same rule as a MongoDB filter for list queries (tests keep them in sync).
 *
 *   At risk  — has ordered, but not in the last 60 days
 *   VIP      — ≥ 5 orders or ≥ Rs 50,000 spent (delivered)
 *   New      — 0 or 1 order
 *   Regular  — everyone else
 */
import type { CustomerSegment } from "@/types/customer";

export const AT_RISK_AFTER_DAYS = 60;
export const VIP_MIN_ORDERS = 5;
export const VIP_MIN_SPENT = 50_000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface SegmentStats {
  ordersCount: number;
  totalSpent: number;
  lastOrderAt?: Date | string | null;
}

export function atRiskCutoff(now = new Date()): Date {
  return new Date(now.getTime() - AT_RISK_AFTER_DAYS * DAY_MS);
}

export function customerSegment(stats: SegmentStats, now = new Date()): CustomerSegment {
  const orders = stats.ordersCount ?? 0;
  const last = stats.lastOrderAt ? new Date(stats.lastOrderAt) : null;
  if (orders > 0 && last && last < atRiskCutoff(now)) return "at_risk";
  if (orders >= VIP_MIN_ORDERS || (stats.totalSpent ?? 0) >= VIP_MIN_SPENT) return "vip";
  if (orders <= 1) return "new";
  return "regular";
}

/** MongoDB filter on `Customer.stats` that selects exactly the customers `customerSegment` puts in `segment`. */
export function segmentFilter(segment: CustomerSegment, now = new Date()): Record<string, unknown> {
  const cutoff = atRiskCutoff(now);
  const atRisk = { "stats.ordersCount": { $gt: 0 }, "stats.lastOrderAt": { $lt: cutoff } };
  const notAtRisk = { $or: [{ "stats.ordersCount": { $lte: 0 } }, { "stats.lastOrderAt": { $not: { $lt: cutoff } } }] };
  const vip = { $or: [{ "stats.ordersCount": { $gte: VIP_MIN_ORDERS } }, { "stats.totalSpent": { $gte: VIP_MIN_SPENT } }] };
  const notVip = { "stats.ordersCount": { $lt: VIP_MIN_ORDERS }, "stats.totalSpent": { $lt: VIP_MIN_SPENT } };

  switch (segment) {
    case "at_risk":
      return atRisk;
    case "vip":
      return { $and: [notAtRisk, vip] };
    case "new":
      return { $and: [notAtRisk, notVip, { "stats.ordersCount": { $lte: 1 } }] };
    case "regular":
      return { $and: [notAtRisk, notVip, { "stats.ordersCount": { $gt: 1 } }] };
  }
}
