import { Types } from "mongoose";

import { escapeRegex } from "@/lib/api";
import type { OrderListFilters } from "@/validators/orders";

const PK_OFFSET = "+05:00";

/** Mongo filter for list/export. `withStatus: false` drops the status filter (tab counts). */
export function buildOrderFilter(sellerId: Types.ObjectId | string, q: OrderListFilters, withStatus = true): Record<string, unknown> {
  const filter: Record<string, unknown> = { sellerId: new Types.ObjectId(sellerId.toString()) };
  if (withStatus && q.status && q.status !== "all") filter.status = q.status;
  if (q.channel) filter.channel = q.channel;
  if (q.paymentMethod) filter.paymentMethod = q.paymentMethod;
  if (q.paymentStatus) filter.paymentStatus = q.paymentStatus;
  if (q.customerId) filter.customerId = new Types.ObjectId(q.customerId);
  if (q.from || q.to) {
    const range: Record<string, Date> = {};
    if (q.from) range.$gte = new Date(`${q.from}T00:00:00.000${PK_OFFSET}`);
    if (q.to) range.$lte = new Date(`${q.to}T23:59:59.999${PK_OFFSET}`);
    filter.createdAt = range;
  }
  if (q.search) {
    const text = escapeRegex(q.search);
    const or: Record<string, unknown>[] = [
      { orderNumber: { $regex: text, $options: "i" } },
      { "customerSnapshot.name": { $regex: text, $options: "i" } },
    ];
    const digits = q.search.replace(/[^\d]/g, "");
    if (digits.length >= 4 && /^[\d\s+()-]+$/.test(q.search)) {
      const national = digits.startsWith("0") ? digits.slice(1) : digits.startsWith("92") ? digits.slice(2) : digits;
      or.push({ "customerSnapshot.phone": { $regex: escapeRegex(national) } });
    }
    filter.$or = or;
  }
  return filter;
}

