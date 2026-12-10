/**
 * Seller reports (Phase 4A). Every query filters by `sellerId` and a `[from, to)` window in
 * Pakistan time (see ./range). Money is integer PKR.
 *
 * Definitions (also shown on the Reports page):
 *  - Orders value ("booked sales"): sum of `total` of orders *placed* in the period, cancelled excluded.
 *  - Delivered sales: `total − amountRefunded` of orders *delivered* in the period (by `deliveredAt`)
 *    that were not cancelled or returned afterwards.
 *  - AOV: orders value ÷ orders placed (cancelled excluded).
 *  - Product revenue / units: item lines of orders placed in the period, net of cancelled and
 *    returned quantity; cancelled and returned orders excluded (shipping/discounts not included).
 *  - New customer: their first non-cancelled order ever falls inside the period; returning otherwise.
 *  - AI: chats = conversations with a customer message in the period; handoff rate = chats handed
 *    to the seller in the period ÷ chats; AI orders = orders created by the agent (cancelled excluded).
 *  - Parcel return (RTO) rate: parcels returned ÷ (delivered + returned), by the date they finished.
 *    Average delivery days: pickup (or booking) → delivery, for parcels delivered in the period.
 *  - Return rate: return/exchange requests opened in the period ÷ orders delivered in the period.
 *  - Money comes from the ledger summary (`getLedgerSummary`); COD outstanding/overdue are all-time.
 */
import { Types } from "mongoose";

import { ORDER_CHANNEL_LABELS, ORDER_CHANNELS, type OrderChannel } from "@/constants/channels";
import { courierName, type Courier } from "@/constants/couriers";
import { ORDER_STATUS_LABELS, ORDER_STATUSES, type OrderStatus } from "@/constants/orders";
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type PaymentMethod } from "@/constants/payments";
import { RETURN_REASON_LABELS, type ReturnReason } from "@/constants/returns";
import { connectDB } from "@/lib/db";
import { fileUrl } from "@/lib/storage";
import { Conversation } from "@/models/Conversation";
import { Message } from "@/models/Message";
import { Order } from "@/models/Order";
import { Product } from "@/models/Product";
import { ReturnRequest } from "@/models/ReturnRequest";
import { Shipment } from "@/models/Shipment";
import { getLedgerSummary } from "@/services/ledger";
import type { LedgerSummaryDTO } from "@/types/payments";

import { bucketKeyExpr, bucketLabel, pctChange, resolveRange, type Period, type RangeInput, type ResolvedRange } from "./range";

type Oid = Types.ObjectId | string;
const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);
const within = (p: Period) => ({ $gte: p.from, $lt: p.to });
const NOT_CANCELLED = { $ne: ["$status", "cancelled"] };

/** `limit`: rows in top-N lists (CSV exports ask for more). */
export interface ReportOptions {
  limit?: number;
}

export interface Metric {
  value: number;
  previous: number;
  /** % change vs the previous period (null when the previous value is 0 and this one isn't). */
  change: number | null;
}

const metric = (value: number, previous: number): Metric => ({ value, previous, change: pctChange(value, previous) });
const ratio = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);

export interface RangeMeta {
  key: ResolvedRange["key"];
  label: string;
  fromDay: string;
  toDay: string;
  granularity: ResolvedRange["granularity"];
  previousLabel: string;
  previousFromDay: string;
  previousToDay: string;
}

function meta(r: ResolvedRange): RangeMeta {
  return {
    key: r.key,
    label: r.label,
    fromDay: r.fromDay,
    toDay: r.toDay,
    granularity: r.granularity,
    previousLabel: r.previous.label,
    previousFromDay: r.previous.fromDay,
    previousToDay: r.previous.toDay,
  };
}

// ---------------------------------------------------------------------------
// Sales
// ---------------------------------------------------------------------------

interface OrderBucket {
  orders: number;
  validOrders: number;
  value: number;
  cancelled: number;
}

async function placedByBucket(seller: Types.ObjectId, p: Period, r: ResolvedRange): Promise<Map<string, OrderBucket>> {
  const rows = await Order.aggregate<OrderBucket & { _id: string }>([
    { $match: { sellerId: seller, createdAt: within(p) } },
    {
      $group: {
        _id: bucketKeyExpr(r.granularity, "createdAt"),
        orders: { $sum: 1 },
        validOrders: { $sum: { $cond: [NOT_CANCELLED, 1, 0] } },
        cancelled: { $sum: { $cond: [NOT_CANCELLED, 0, 1] } },
        value: { $sum: { $cond: [NOT_CANCELLED, "$total", 0] } },
      },
    },
  ]);
  return new Map(rows.map(({ _id, ...rest }) => [_id, rest]));
}

async function deliveredByBucket(seller: Types.ObjectId, p: Period, r: ResolvedRange): Promise<Map<string, { count: number; value: number }>> {
  const rows = await Order.aggregate<{ _id: string; count: number; value: number }>([
    { $match: { sellerId: seller, deliveredAt: within(p), status: { $nin: ["cancelled", "returned"] } } },
    {
      $group: {
        _id: bucketKeyExpr(r.granularity, "deliveredAt"),
        count: { $sum: 1 },
        value: { $sum: { $max: [0, { $subtract: ["$total", { $ifNull: ["$amountRefunded", 0] }] }] } },
      },
    },
  ]);
  return new Map(rows.map(({ _id, ...rest }) => [_id, rest]));
}

const sum = <T>(m: Map<string, T>, f: (v: T) => number) => [...m.values()].reduce((n, v) => n + f(v), 0);

export interface SalesPoint {
  key: string;
  label: string;
  orders: number;
  ordersValue: number;
  deliveredSales: number;
  aov: number;
  prevOrdersValue: number;
  prevDeliveredSales: number;
  prevOrders: number;
}

export interface SalesReport {
  range: RangeMeta;
  totals: {
    ordersValue: Metric;
    deliveredSales: Metric;
    orders: Metric;
    deliveredOrders: Metric;
    cancelledOrders: Metric;
    aov: Metric;
  };
  series: SalesPoint[];
}

export async function getSalesReport(sellerId: Oid, input: RangeInput | ResolvedRange = {}, now = new Date()): Promise<SalesReport> {
  await connectDB();
  const r = "buckets" in input ? input : resolveRange(input, now);
  const seller = oid(sellerId);
  const [placed, prevPlaced, delivered, prevDelivered] = await Promise.all([
    placedByBucket(seller, r, r),
    placedByBucket(seller, r.previous, r),
    deliveredByBucket(seller, r, r),
    deliveredByBucket(seller, r.previous, r),
  ]);

  const series: SalesPoint[] = r.buckets.map((key, i) => {
    const pk = r.previous.buckets[i];
    const cur = placed.get(key);
    const prev = pk ? prevPlaced.get(pk) : undefined;
    return {
      key,
      label: bucketLabel(key, r.granularity),
      orders: cur?.validOrders ?? 0,
      ordersValue: cur?.value ?? 0,
      deliveredSales: delivered.get(key)?.value ?? 0,
      aov: cur?.validOrders ? Math.round(cur.value / cur.validOrders) : 0,
      prevOrdersValue: prev?.value ?? 0,
      prevDeliveredSales: pk ? (prevDelivered.get(pk)?.value ?? 0) : 0,
      prevOrders: prev?.validOrders ?? 0,
    };
  });

  const v = sum(placed, (b) => b.value);
  const pv = sum(prevPlaced, (b) => b.value);
  const n = sum(placed, (b) => b.validOrders);
  const pn = sum(prevPlaced, (b) => b.validOrders);
  return {
    range: meta(r),
    totals: {
      ordersValue: metric(v, pv),
      deliveredSales: metric(sum(delivered, (b) => b.value), sum(prevDelivered, (b) => b.value)),
      orders: metric(n, pn),
      deliveredOrders: metric(sum(delivered, (b) => b.count), sum(prevDelivered, (b) => b.count)),
      cancelledOrders: metric(sum(placed, (b) => b.cancelled), sum(prevPlaced, (b) => b.cancelled)),
      aov: metric(n ? Math.round(v / n) : 0, pn ? Math.round(pv / pn) : 0),
    },
    series,
  };
}

// ---------------------------------------------------------------------------
// Orders: status, channel, payment method
// ---------------------------------------------------------------------------

export interface BreakdownRow<K extends string = string> {
  key: K;
  label: string;
  count: number;
  /** Orders value (cancelled excluded). */
  value: number;
  previousCount: number;
}

export interface OrdersReport {
  range: RangeMeta;
  totals: { orders: Metric; cancelRate: Metric; aiShare: Metric };
  byStatus: BreakdownRow<OrderStatus>[];
  byChannel: BreakdownRow<OrderChannel>[];
  byPayment: BreakdownRow<PaymentMethod>[];
  /** Orders placed per bucket, split by channel. */
  series: ({ key: string; label: string; total: number } & Record<OrderChannel, number>)[];
}

async function groupOrders(seller: Types.ObjectId, p: Period, field: string) {
  const rows = await Order.aggregate<{ _id: string; count: number; value: number }>([
    { $match: { sellerId: seller, createdAt: within(p) } },
    { $group: { _id: `$${field}`, count: { $sum: 1 }, value: { $sum: { $cond: [NOT_CANCELLED, "$total", 0] } } } },
  ]);
  return new Map(rows.map((x) => [x._id, x]));
}

function breakdown<K extends string>(keys: readonly K[], labels: Record<K, string>, cur: Map<string, { count: number; value: number }>, prev: Map<string, { count: number }>): BreakdownRow<K>[] {
  return keys
    .map((key) => ({ key, label: labels[key], count: cur.get(key)?.count ?? 0, value: cur.get(key)?.value ?? 0, previousCount: prev.get(key)?.count ?? 0 }))
    .filter((row) => row.count > 0 || row.previousCount > 0)
    .sort((a, b) => b.count - a.count || b.value - a.value);
}

async function agentOrderCount(seller: Types.ObjectId, p: Period) {
  return Order.countDocuments({ sellerId: seller, createdAt: within(p), "createdBy.type": "agent", status: { $ne: "cancelled" } });
}

export async function getOrdersReport(sellerId: Oid, input: RangeInput | ResolvedRange = {}, now = new Date()): Promise<OrdersReport> {
  await connectDB();
  const r = "buckets" in input ? input : resolveRange(input, now);
  const seller = oid(sellerId);
  const [status, prevStatus, channel, prevChannel, payment, prevPayment, seriesRows, ai, prevAi] = await Promise.all([
    groupOrders(seller, r, "status"),
    groupOrders(seller, r.previous, "status"),
    groupOrders(seller, r, "channel"),
    groupOrders(seller, r.previous, "channel"),
    groupOrders(seller, r, "paymentMethod"),
    groupOrders(seller, r.previous, "paymentMethod"),
    Order.aggregate<{ _id: { b: string; c: OrderChannel }; n: number }>([
      { $match: { sellerId: seller, createdAt: within(r) } },
      { $group: { _id: { b: bucketKeyExpr(r.granularity, "createdAt"), c: "$channel" }, n: { $sum: 1 } } },
    ]),
    agentOrderCount(seller, r),
    agentOrderCount(seller, r.previous),
  ]);

  const total = sum(status, (x) => x.count);
  const prevTotal = sum(prevStatus, (x) => x.count);
  const cancelled = status.get("cancelled")?.count ?? 0;
  const prevCancelled = prevStatus.get("cancelled")?.count ?? 0;

  const byBucket = new Map<string, Record<string, number>>();
  for (const row of seriesRows) {
    const m = byBucket.get(row._id.b) ?? {};
    m[row._id.c] = (m[row._id.c] ?? 0) + row.n;
    byBucket.set(row._id.b, m);
  }

  return {
    range: meta(r),
    totals: {
      orders: metric(total, prevTotal),
      cancelRate: metric(ratio(cancelled, total), ratio(prevCancelled, prevTotal)),
      aiShare: metric(ratio(ai, total - cancelled), ratio(prevAi, prevTotal - prevCancelled)),
    },
    byStatus: breakdown(ORDER_STATUSES, ORDER_STATUS_LABELS, status, prevStatus),
    byChannel: breakdown(ORDER_CHANNELS, ORDER_CHANNEL_LABELS, channel, prevChannel),
    byPayment: breakdown(PAYMENT_METHODS, PAYMENT_METHOD_LABELS, payment, prevPayment),
    series: r.buckets.map((key) => {
      const m = byBucket.get(key) ?? {};
      const counts = Object.fromEntries(ORDER_CHANNELS.map((c) => [c, m[c] ?? 0])) as Record<OrderChannel, number>;
      return { key, label: bucketLabel(key, r.granularity), total: ORDER_CHANNELS.reduce((n, c) => n + counts[c], 0), ...counts };
    }),
  };
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export interface ProductRow {
  productId: string;
  name: string;
  imageUrl: string | null;
  units: number;
  revenue: number;
  orders: number;
  previousRevenue: number;
  previousUnits: number;
}

export interface LowStockRow {
  productId: string;
  name: string;
  imageUrl: string | null;
  stockQuantity: number;
  lowStockThreshold: number;
  /** Net units sold in the last 30 days. */
  soldLast30Days: number;
  /** Days until it runs out at the last-30-days pace (null when it isn't selling). */
  daysLeft: number | null;
}

export interface ProductsReport {
  range: RangeMeta;
  totals: { unitsSold: Metric; productRevenue: Metric; productsSold: Metric };
  topByRevenue: ProductRow[];
  topByUnits: ProductRow[];
  lowStock: LowStockRow[];
}

interface ProductAgg {
  _id: Types.ObjectId;
  name: string;
  units: number;
  revenue: number;
  orders: number;
}

async function productSales(seller: Types.ObjectId, p: Period, productIds?: Types.ObjectId[]): Promise<ProductAgg[]> {
  const netUnits = {
    $max: [0, { $subtract: ["$items.quantity", { $add: [{ $ifNull: ["$items.cancelledQuantity", 0] }, { $ifNull: ["$items.returnedQuantity", 0] }] }] }],
  };
  return Order.aggregate<ProductAgg>([
    { $match: { sellerId: seller, createdAt: within(p), status: { $nin: ["cancelled", "returned"] }, ...(productIds ? { "items.productId": { $in: productIds } } : {}) } },
    { $unwind: "$items" },
    ...(productIds ? [{ $match: { "items.productId": { $in: productIds } } }] : []),
    { $project: { productId: "$items.productId", name: "$items.name", unitPrice: "$items.unitPrice", units: netUnits, createdAt: 1 } },
    { $match: { units: { $gt: 0 } } },
    { $sort: { createdAt: 1 } },
    {
      $group: {
        _id: "$productId",
        name: { $last: "$name" },
        units: { $sum: "$units" },
        revenue: { $sum: { $multiply: ["$units", "$unitPrice"] } },
        orderIds: { $addToSet: "$_id" },
      },
    },
    { $project: { name: 1, units: 1, revenue: 1, orders: { $size: "$orderIds" } } },
  ]);
}

function lowStockFilter(seller: Types.ObjectId) {
  return { sellerId: seller, archivedAt: null, status: { $ne: "draft" as const }, $expr: { $lte: ["$stockQuantity", "$lowStockThreshold"] } };
}

export async function countLowStock(sellerId: Oid): Promise<number> {
  await connectDB();
  return Product.countDocuments(lowStockFilter(oid(sellerId)));
}

export async function getLowStock(sellerId: Oid, limit = 20, now = new Date()): Promise<LowStockRow[]> {
  await connectDB();
  const seller = oid(sellerId);
  const products = await Product.find(lowStockFilter(seller), { name: 1, images: 1, stockQuantity: 1, lowStockThreshold: 1 }).sort({ stockQuantity: 1, name: 1 }).limit(limit).lean();
  if (!products.length) return [];
  const last30 = resolveRange({ range: "30d" }, now);
  const sold = new Map((await productSales(seller, last30, products.map((p) => p._id))).map((s) => [s._id.toString(), s.units]));
  return products.map((p) => {
    const soldLast30Days = sold.get(p._id.toString()) ?? 0;
    return {
      productId: p._id.toString(),
      name: p.name,
      imageUrl: p.images?.[0] ? fileUrl(p.images[0]) : null,
      stockQuantity: p.stockQuantity,
      lowStockThreshold: p.lowStockThreshold,
      soldLast30Days,
      daysLeft: soldLast30Days > 0 ? Math.floor(p.stockQuantity / (soldLast30Days / 30)) : null,
    };
  });
}

export async function getTopProducts(sellerId: Oid, r: ResolvedRange, limit = 10): Promise<{ byRevenue: ProductRow[]; byUnits: ProductRow[]; current: ProductAgg[]; previous: ProductAgg[] }> {
  const seller = oid(sellerId);
  const [current, previous] = await Promise.all([productSales(seller, r), productSales(seller, r.previous)]);
  const prev = new Map(previous.map((p) => [p._id.toString(), p]));
  const pick = (rows: ProductAgg[]) => rows.slice(0, limit);
  const byRevenue = pick([...current].sort((a, b) => b.revenue - a.revenue || b.units - a.units));
  const byUnits = pick([...current].sort((a, b) => b.units - a.units || b.revenue - a.revenue));
  const ids = [...new Set([...byRevenue, ...byUnits].map((p) => p._id.toString()))].map((id) => new Types.ObjectId(id));
  const products = ids.length ? await Product.find({ _id: { $in: ids }, sellerId: seller }, { name: 1, images: 1, archivedAt: 1 }).lean() : [];
  const info = new Map(products.map((p) => [p._id.toString(), p]));
  const row = (p: ProductAgg): ProductRow => {
    const id = p._id.toString();
    const prod = info.get(id);
    return {
      productId: id,
      name: prod && !prod.archivedAt ? prod.name : p.name,
      imageUrl: prod?.images?.[0] ? fileUrl(prod.images[0]) : null,
      units: p.units,
      revenue: p.revenue,
      orders: p.orders,
      previousRevenue: prev.get(id)?.revenue ?? 0,
      previousUnits: prev.get(id)?.units ?? 0,
    };
  };
  return { byRevenue: byRevenue.map(row), byUnits: byUnits.map(row), current, previous };
}

export async function getProductsReport(sellerId: Oid, input: RangeInput | ResolvedRange = {}, now = new Date(), opts: ReportOptions = {}): Promise<ProductsReport> {
  await connectDB();
  const r = "buckets" in input ? input : resolveRange(input, now);
  const [top, lowStock] = await Promise.all([getTopProducts(sellerId, r, opts.limit ?? 10), getLowStock(sellerId, opts.limit ?? 20, now)]);
  const total = (rows: ProductAgg[], f: (p: ProductAgg) => number) => rows.reduce((n, p) => n + f(p), 0);
  return {
    range: meta(r),
    totals: {
      unitsSold: metric(total(top.current, (p) => p.units), total(top.previous, (p) => p.units)),
      productRevenue: metric(total(top.current, (p) => p.revenue), total(top.previous, (p) => p.revenue)),
      productsSold: metric(top.current.length, top.previous.length),
    },
    topByRevenue: top.byRevenue,
    topByUnits: top.byUnits,
    lowStock,
  };
}

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------

export interface CustomerRow {
  customerId: string;
  name: string;
  orders: number;
  value: number;
  isNew: boolean;
}

export interface CustomersReport {
  range: RangeMeta;
  totals: { customers: Metric; newCustomers: Metric; returningCustomers: Metric; repeatRate: Metric; newRevenue: Metric; returningRevenue: Metric };
  series: { key: string; label: string; newCustomers: number; returningCustomers: number }[];
  topCustomers: CustomerRow[];
}

interface CustomerAgg {
  _id: Types.ObjectId;
  orders: number;
  value: number;
  name: string;
  firstInRange: Date;
}

async function customerMix(seller: Types.ObjectId, p: Period) {
  const rows = await Order.aggregate<CustomerAgg>([
    { $match: { sellerId: seller, createdAt: within(p), status: { $ne: "cancelled" } } },
    { $sort: { createdAt: 1 } },
    { $group: { _id: "$customerId", orders: { $sum: 1 }, value: { $sum: "$total" }, name: { $last: "$customerSnapshot.name" }, firstInRange: { $first: "$createdAt" } } },
  ]);
  if (!rows.length) return { rows, isNew: new Map<string, boolean>() };
  const earlier = await Order.aggregate<{ _id: Types.ObjectId }>([
    { $match: { sellerId: seller, customerId: { $in: rows.map((x) => x._id) }, createdAt: { $lt: p.from }, status: { $ne: "cancelled" } } },
    { $group: { _id: "$customerId" } },
  ]);
  const returning = new Set(earlier.map((x) => x._id.toString()));
  return { rows, isNew: new Map(rows.map((x) => [x._id.toString(), !returning.has(x._id.toString())])) };
}

export async function getCustomersReport(sellerId: Oid, input: RangeInput | ResolvedRange = {}, now = new Date(), opts: ReportOptions = {}): Promise<CustomersReport> {
  await connectDB();
  const r = "buckets" in input ? input : resolveRange(input, now);
  const seller = oid(sellerId);
  const [cur, prev] = await Promise.all([customerMix(seller, r), customerMix(seller, r.previous)]);

  const tally = (m: Awaited<ReturnType<typeof customerMix>>) => {
    let n = 0;
    let nv = 0;
    let rv = 0;
    for (const row of m.rows) {
      if (m.isNew.get(row._id.toString())) {
        n += 1;
        nv += row.value;
      } else rv += row.value;
    }
    return { customers: m.rows.length, newCustomers: n, returning: m.rows.length - n, newRevenue: nv, returningRevenue: rv };
  };
  const a = tally(cur);
  const b = tally(prev);

  // Bucket each customer by their first order in the period.
  const keyOf = (d: Date) => {
    const iso = new Date(d.getTime() + 5 * 3600_000).toISOString();
    if (r.granularity === "hour") return iso.slice(0, 13);
    const day = iso.slice(0, 10);
    if (r.granularity === "day") return day;
    return [...r.buckets].reverse().find((k) => k <= day) ?? r.buckets[0];
  };
  const counts = new Map<string, { n: number; r: number }>();
  for (const row of cur.rows) {
    const k = keyOf(new Date(row.firstInRange));
    const c = counts.get(k) ?? { n: 0, r: 0 };
    if (cur.isNew.get(row._id.toString())) c.n += 1;
    else c.r += 1;
    counts.set(k, c);
  }

  return {
    range: meta(r),
    totals: {
      customers: metric(a.customers, b.customers),
      newCustomers: metric(a.newCustomers, b.newCustomers),
      returningCustomers: metric(a.returning, b.returning),
      repeatRate: metric(ratio(a.returning, a.customers), ratio(b.returning, b.customers)),
      newRevenue: metric(a.newRevenue, b.newRevenue),
      returningRevenue: metric(a.returningRevenue, b.returningRevenue),
    },
    series: r.buckets.map((key) => ({ key, label: bucketLabel(key, r.granularity), newCustomers: counts.get(key)?.n ?? 0, returningCustomers: counts.get(key)?.r ?? 0 })),
    topCustomers: [...cur.rows]
      .sort((x, y) => y.value - x.value || y.orders - x.orders)
      .slice(0, opts.limit ?? 10)
      .map((x) => ({ customerId: x._id.toString(), name: x.name ?? "Customer", orders: x.orders, value: x.value, isNew: cur.isNew.get(x._id.toString()) ?? false })),
  };
}

// ---------------------------------------------------------------------------
// AI agent
// ---------------------------------------------------------------------------

export interface AgentReport {
  range: RangeMeta;
  totals: {
    chats: Metric;
    newChats: Metric;
    customerMessages: Metric;
    aiMessages: Metric;
    sellerMessages: Metric;
    aiOrders: Metric;
    aiOrdersValue: Metric;
    handoffs: Metric;
    handoffRate: Metric;
    /** % of replies to customers written by the AI. */
    aiReplyShare: Metric;
  };
  series: { key: string; label: string; aiMessages: number; aiOrders: number; customerMessages: number }[];
}

async function agentTotals(seller: Types.ObjectId, p: Period) {
  const [msgs, chats, newChats, handoffs, orders] = await Promise.all([
    Message.aggregate<{ _id: { d: string; s: string }; n: number }>([
      { $match: { sellerId: seller, createdAt: within(p) } },
      { $group: { _id: { d: "$direction", s: "$sender" }, n: { $sum: 1 } } },
    ]),
    Message.aggregate<{ n: number }>([
      { $match: { sellerId: seller, createdAt: within(p), direction: "inbound" } },
      { $group: { _id: "$conversationId" } },
      { $count: "n" },
    ]),
    Conversation.countDocuments({ sellerId: seller, createdAt: within(p) }),
    Conversation.countDocuments({ sellerId: seller, handoffAt: within(p) }),
    Order.aggregate<{ n: number; value: number }>([
      { $match: { sellerId: seller, createdAt: within(p), "createdBy.type": "agent", status: { $ne: "cancelled" } } },
      { $group: { _id: null, n: { $sum: 1 }, value: { $sum: "$total" } } },
    ]),
  ]);
  const count = (d: string, s?: string) => msgs.filter((m) => m._id.d === d && (!s || m._id.s === s)).reduce((n, m) => n + m.n, 0);
  const ai = count("outbound", "agent");
  const seller_ = count("outbound", "seller");
  const c = chats[0]?.n ?? 0;
  return {
    chats: c,
    newChats,
    customerMessages: count("inbound"),
    aiMessages: ai,
    sellerMessages: seller_,
    aiOrders: orders[0]?.n ?? 0,
    aiOrdersValue: orders[0]?.value ?? 0,
    handoffs,
    handoffRate: ratio(Math.min(handoffs, c), c),
    aiReplyShare: ratio(ai, ai + seller_),
  };
}

export async function getAgentReport(sellerId: Oid, input: RangeInput | ResolvedRange = {}, now = new Date()): Promise<AgentReport> {
  await connectDB();
  const r = "buckets" in input ? input : resolveRange(input, now);
  const seller = oid(sellerId);
  const [cur, prev, msgSeries, orderSeries] = await Promise.all([
    agentTotals(seller, r),
    agentTotals(seller, r.previous),
    Message.aggregate<{ _id: { b: string; d: string; s: string }; n: number }>([
      { $match: { sellerId: seller, createdAt: within(r), $or: [{ direction: "inbound" }, { sender: "agent" }] } },
      { $group: { _id: { b: bucketKeyExpr(r.granularity, "createdAt"), d: "$direction", s: "$sender" }, n: { $sum: 1 } } },
    ]),
    Order.aggregate<{ _id: string; n: number }>([
      { $match: { sellerId: seller, createdAt: within(r), "createdBy.type": "agent", status: { $ne: "cancelled" } } },
      { $group: { _id: bucketKeyExpr(r.granularity, "createdAt"), n: { $sum: 1 } } },
    ]),
  ]);
  const orders = new Map(orderSeries.map((o) => [o._id, o.n]));
  const totals = Object.fromEntries(Object.keys(cur).map((k) => [k, metric(cur[k as keyof typeof cur], prev[k as keyof typeof prev])])) as AgentReport["totals"];
  return {
    range: meta(r),
    totals,
    series: r.buckets.map((key) => ({
      key,
      label: bucketLabel(key, r.granularity),
      aiMessages: msgSeries.filter((m) => m._id.b === key && m._id.s === "agent" && m._id.d === "outbound").reduce((n, m) => n + m.n, 0),
      customerMessages: msgSeries.filter((m) => m._id.b === key && m._id.d === "inbound").reduce((n, m) => n + m.n, 0),
      aiOrders: orders.get(key) ?? 0,
    })),
  };
}

// ---------------------------------------------------------------------------
// Shipping & returns
// ---------------------------------------------------------------------------

export interface CourierRow {
  courier: Courier | "self";
  name: string;
  booked: number;
  delivered: number;
  returned: number;
  /** % of finished parcels that came back. */
  rtoRate: number;
  avgDeliveryDays: number | null;
  /** Average shipping charge per parcel booked in the period (integer PKR). */
  avgCost: number;
  /** Shipping + return charges + weight adjustments of parcels booked in the period. */
  totalCost: number;
}

export interface ShippingReport {
  range: RangeMeta;
  totals: {
    booked: Metric;
    delivered: Metric;
    returned: Metric;
    rtoRate: Metric;
    avgDeliveryDays: Metric;
    avgCost: Metric;
    returnRequests: Metric;
    returnRate: Metric;
  };
  couriers: CourierRow[];
  returnReasons: { reason: ReturnReason; label: string; count: number; share: number }[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

async function shippingTotals(seller: Types.ObjectId, p: Period) {
  const courierKey = { $ifNull: ["$courier", "self"] };
  const [booked, finished, returnReqs, deliveredOrders] = await Promise.all([
    Shipment.aggregate<{ _id: string; n: number; charge: number; cost: number }>([
      { $match: { sellerId: seller, createdAt: within(p), status: { $ne: "cancelled" } } },
      {
        $group: {
          _id: courierKey,
          n: { $sum: 1 },
          charge: { $sum: "$shippingCharge" },
          cost: { $sum: { $add: ["$shippingCharge", { $ifNull: ["$returnCharge", 0] }, { $max: [0, { $ifNull: ["$weightAdjustment", 0] }] }] } },
        },
      },
    ]),
    Shipment.aggregate<{ _id: string; delivered: number; returned: number; days: number; timed: number }>([
      { $match: { sellerId: seller, $or: [{ status: "delivered", deliveredAt: within(p) }, { status: "returned", returnedAt: within(p) }] } },
      {
        $project: {
          courier: courierKey,
          status: 1,
          days: {
            $cond: [
              { $and: [{ $eq: ["$status", "delivered"] }, { $ne: [{ $ifNull: ["$pickedUpAt", { $ifNull: ["$bookedAt", "$createdAt"] }] }, null] }] },
              { $divide: [{ $subtract: ["$deliveredAt", { $ifNull: ["$pickedUpAt", { $ifNull: ["$bookedAt", "$createdAt"] }] }] }, DAY_MS] },
              null,
            ],
          },
        },
      },
      {
        $group: {
          _id: "$courier",
          delivered: { $sum: { $cond: [{ $eq: ["$status", "delivered"] }, 1, 0] } },
          returned: { $sum: { $cond: [{ $eq: ["$status", "returned"] }, 1, 0] } },
          days: { $sum: { $ifNull: ["$days", 0] } },
          timed: { $sum: { $cond: [{ $eq: ["$days", null] }, 0, 1] } },
        },
      },
    ]),
    ReturnRequest.aggregate<{ _id: ReturnReason; n: number }>([
      { $match: { sellerId: seller, createdAt: within(p), isDispute: { $ne: true } } },
      { $group: { _id: "$reason", n: { $sum: 1 } } },
    ]),
    Order.countDocuments({ sellerId: seller, deliveredAt: within(p) }),
  ]);
  return { booked, finished, returnReqs, deliveredOrders };
}

export async function getShippingReport(sellerId: Oid, input: RangeInput | ResolvedRange = {}, now = new Date()): Promise<ShippingReport> {
  await connectDB();
  const r = "buckets" in input ? input : resolveRange(input, now);
  const seller = oid(sellerId);
  const [cur, prev] = await Promise.all([shippingTotals(seller, r), shippingTotals(seller, r.previous)]);

  const roll = (t: typeof cur) => {
    const booked = t.booked.reduce((n, x) => n + x.n, 0);
    const charge = t.booked.reduce((n, x) => n + x.charge, 0);
    const delivered = t.finished.reduce((n, x) => n + x.delivered, 0);
    const returned = t.finished.reduce((n, x) => n + x.returned, 0);
    const days = t.finished.reduce((n, x) => n + x.days, 0);
    const timed = t.finished.reduce((n, x) => n + x.timed, 0);
    const requests = t.returnReqs.reduce((n, x) => n + x.n, 0);
    return {
      booked,
      delivered,
      returned,
      rtoRate: ratio(returned, delivered + returned),
      avgDeliveryDays: timed ? Math.round((days / timed) * 10) / 10 : 0,
      avgCost: booked ? Math.round(charge / booked) : 0,
      returnRequests: requests,
      returnRate: ratio(requests, t.deliveredOrders),
    };
  };
  const a = roll(cur);
  const b = roll(prev);

  const keys = new Set([...cur.booked.map((x) => x._id), ...cur.finished.map((x) => x._id)]);
  const couriers: CourierRow[] = [...keys]
    .map((key) => {
      const bk = cur.booked.find((x) => x._id === key);
      const fin = cur.finished.find((x) => x._id === key);
      const delivered = fin?.delivered ?? 0;
      const returned = fin?.returned ?? 0;
      return {
        courier: key as Courier | "self",
        name: key === "self" ? "Self delivery" : courierName(key as Courier),
        booked: bk?.n ?? 0,
        delivered,
        returned,
        rtoRate: ratio(returned, delivered + returned),
        avgDeliveryDays: fin?.timed ? Math.round((fin.days / fin.timed) * 10) / 10 : null,
        avgCost: bk?.n ? Math.round(bk.charge / bk.n) : 0,
        totalCost: bk?.cost ?? 0,
      };
    })
    .sort((x, y) => y.booked - x.booked || y.delivered - x.delivered);

  const totalReasons = a.returnRequests;
  return {
    range: meta(r),
    totals: {
      booked: metric(a.booked, b.booked),
      delivered: metric(a.delivered, b.delivered),
      returned: metric(a.returned, b.returned),
      rtoRate: metric(a.rtoRate, b.rtoRate),
      avgDeliveryDays: metric(a.avgDeliveryDays, b.avgDeliveryDays),
      avgCost: metric(a.avgCost, b.avgCost),
      returnRequests: metric(a.returnRequests, b.returnRequests),
      returnRate: metric(a.returnRate, b.returnRate),
    },
    couriers,
    returnReasons: cur.returnReqs
      .map((x) => ({ reason: x._id, label: RETURN_REASON_LABELS[x._id] ?? x._id, count: x.n, share: ratio(x.n, totalReasons) }))
      .sort((x, y) => y.count - x.count),
  };
}

// ---------------------------------------------------------------------------
// Money (ledger)
// ---------------------------------------------------------------------------

export interface MoneyReport {
  range: RangeMeta;
  /** Ledger summary for the period (`getLedgerSummary`). */
  period: LedgerSummaryDTO;
  previous: LedgerSummaryDTO;
  /** COD still with couriers, all time up to today. */
  codOutstanding: number;
  codOverdue: number;
}

/** First day of the all-time ledger window (before any Karobar data). */
export const LEDGER_EPOCH = "2020-01-01";

export async function getMoneyReport(sellerId: Oid, input: RangeInput | ResolvedRange = {}, now = new Date()): Promise<MoneyReport> {
  const r = "buckets" in input ? input : resolveRange(input, now);
  const [period, previous, allTime] = await Promise.all([
    getLedgerSummary(sellerId, { from: r.fromDay, to: r.toDay }, now),
    getLedgerSummary(sellerId, { from: r.previous.fromDay, to: r.previous.toDay }, now),
    getLedgerSummary(sellerId, { from: LEDGER_EPOCH, to: r.toDay > r.previous.toDay ? r.toDay : r.previous.toDay }, now),
  ]);
  return { range: meta(r), period, previous, codOutstanding: allTime.codOutstanding, codOverdue: allTime.codOverdue };
}

// ---------------------------------------------------------------------------

export const REPORTS = ["sales", "orders", "products", "customers", "agent", "shipping", "money"] as const;
export type ReportName = (typeof REPORTS)[number];

export interface ReportMap {
  sales: SalesReport;
  orders: OrdersReport;
  products: ProductsReport;
  customers: CustomersReport;
  agent: AgentReport;
  shipping: ShippingReport;
  money: MoneyReport;
}

const LOADERS: { [K in ReportName]: (sellerId: Oid, r: ResolvedRange, now: Date, opts: ReportOptions) => Promise<ReportMap[K]> } = {
  sales: getSalesReport,
  orders: getOrdersReport,
  products: getProductsReport,
  customers: getCustomersReport,
  agent: getAgentReport,
  shipping: getShippingReport,
  money: getMoneyReport,
};

export async function getReport<K extends ReportName>(sellerId: Oid, name: K, input: RangeInput = {}, now = new Date(), opts: ReportOptions = {}): Promise<ReportMap[K]> {
  return LOADERS[name](sellerId, resolveRange(input, now), now, opts) as Promise<ReportMap[K]>;
}
