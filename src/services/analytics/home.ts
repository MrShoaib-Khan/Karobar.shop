/** Dashboard home: "needs your attention", key stats with sparklines, recent orders, top products, setup. */
import { Types } from "mongoose";

import type { OrderChannel } from "@/constants/channels";
import type { OrderStatus } from "@/constants/orders";
import { connectDB } from "@/lib/db";
import { Channel } from "@/models/Channel";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { Product } from "@/models/Product";
import { ReturnRequest } from "@/models/ReturnRequest";
import { Shipment } from "@/models/Shipment";
import { getInboxSummary } from "@/services/conversations";

import { resolveRange, type RangeKey } from "./range";
import { countLowStock, getMoneyReport, getSalesReport, getTopProducts, type Metric, type ProductRow, type RangeMeta, type SalesPoint } from "./reports";

type Oid = Types.ObjectId | string;
const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);

export const HOME_RANGES = ["today", "7d", "30d"] as const satisfies readonly RangeKey[];
export type HomeRange = (typeof HOME_RANGES)[number];

export const ATTENTION_KINDS = ["confirm", "book", "failed_delivery", "payment_proofs", "returns", "chats", "low_stock", "cod_overdue"] as const;
export type AttentionKind = (typeof ATTENTION_KINDS)[number];

export interface AttentionItem {
  kind: AttentionKind;
  count: number;
  title: string;
  hint: string | null;
  href: string;
  /** "urgent" items are shown first and in red/amber. */
  urgency: "urgent" | "normal";
  /** Rupees for money items (COD overdue). */
  amount?: number;
}

export interface RecentOrderRow {
  id: string;
  orderNumber: string;
  customerName: string;
  total: number;
  status: OrderStatus;
  channel: OrderChannel;
  itemsSummary: string;
  createdAt: string;
  byAgent: boolean;
}

export interface SetupStep {
  key: "product" | "channel" | "order";
  title: string;
  description: string;
  href: string;
  done: boolean;
}

export interface HomeDTO {
  range: RangeMeta;
  today: { orders: number; ordersValue: number };
  isNew: boolean;
  setup: SetupStep[];
  attention: AttentionItem[];
  stats: { ordersValue: Metric; deliveredSales: Metric; orders: Metric; aov: Metric };
  series: SalesPoint[];
  recentOrders: RecentOrderRow[];
  topProducts: ProductRow[];
}

const SOON_MS = 6 * 60 * 60 * 1000;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export async function getAttention(sellerId: Oid, now = new Date(), codOverdue?: number): Promise<AttentionItem[]> {
  await connectDB();
  const seller = oid(sellerId);
  const [toConfirm, dueSoon, toBook, failed, proofs, returns, inbox, lowStock, money] = await Promise.all([
    Order.countDocuments({ sellerId: seller, status: "pending" }),
    Order.countDocuments({ sellerId: seller, status: "pending", confirmBy: { $ne: null, $lt: new Date(now.getTime() + SOON_MS) } }),
    Order.countDocuments({ sellerId: seller, status: { $in: ["confirmed", "processing"] }, shipmentId: null }),
    Shipment.countDocuments({ sellerId: seller, isActive: true, status: { $in: ["failed_attempt", "ready_for_return"] }, returnAcceptedAt: null }),
    Payment.countDocuments({ sellerId: seller, status: "submitted" }),
    ReturnRequest.countDocuments({ sellerId: seller, $or: [{ status: "requested" }, { status: "escalated" }] }),
    getInboxSummary(seller),
    countLowStock(seller),
    codOverdue === undefined ? getMoneyReport(seller, { range: "today" }, now).then((m) => m.codOverdue) : Promise.resolve(codOverdue),
  ]);

  const items: AttentionItem[] = [
    {
      kind: "confirm",
      count: toConfirm,
      title: `${plural(toConfirm, "order", "orders")} to confirm`,
      hint: dueSoon ? `${dueSoon} will auto-cancel within 6 hours` : "Confirm before they auto-cancel",
      href: "/dashboard/orders?status=pending",
      urgency: dueSoon ? "urgent" : "normal",
    },
    { kind: "failed_delivery", count: failed, title: `${plural(failed, "parcel", "parcels")} failed delivery`, hint: "Re-attempt or accept the return", href: "/dashboard/shipping?tab=problems", urgency: "urgent" },
    { kind: "chats", count: inbox.needsAttention, title: `${plural(inbox.needsAttention, "chat needs", "chats need")} your reply`, hint: "The AI handed these to you", href: "/dashboard/inbox?filter=attention", urgency: "urgent" },
    { kind: "book", count: toBook, title: `${plural(toBook, "parcel", "parcels")} to book`, hint: "Confirmed orders waiting for a courier", href: "/dashboard/shipping", urgency: "normal" },
    { kind: "payment_proofs", count: proofs, title: `${plural(proofs, "payment screenshot", "payment screenshots")} to check`, hint: "Approve once the money is in your account", href: "/dashboard/payments?tab=proofs", urgency: "normal" },
    { kind: "returns", count: returns, title: `${plural(returns, "return", "returns")} to review`, hint: "Customers are waiting for an answer", href: "/dashboard/returns", urgency: "normal" },
    { kind: "low_stock", count: lowStock, title: `${plural(lowStock, "product", "products")} low on stock`, hint: "Restock before they sell out", href: "/dashboard/products?lowStock=1", urgency: "normal" },
    {
      kind: "cod_overdue",
      count: money > 0 ? 1 : 0,
      amount: money,
      title: "COD payment overdue from couriers",
      hint: "Couriers are late paying you",
      href: "/dashboard/payments?tab=cod",
      urgency: "normal",
    },
  ];
  return items.filter((i) => i.count > 0).sort((a, b) => (a.urgency === b.urgency ? 0 : a.urgency === "urgent" ? -1 : 1));
}

export async function getRecentOrders(sellerId: Oid, limit = 6): Promise<RecentOrderRow[]> {
  await connectDB();
  const rows = await Order.find({ sellerId: oid(sellerId) }, { orderNumber: 1, customerSnapshot: 1, total: 1, status: 1, channel: 1, items: 1, createdAt: 1, createdBy: 1 })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
  return rows.map((o) => {
    const units = (o.items ?? []).reduce((n, i) => n + i.quantity, 0);
    const first = o.items?.[0]?.name ?? "";
    return {
      id: o._id.toString(),
      orderNumber: o.orderNumber,
      customerName: o.customerSnapshot?.name ?? "Customer",
      total: o.total,
      status: o.status,
      channel: o.channel,
      itemsSummary: units > 1 ? `${first} + ${units - 1} more` : first,
      createdAt: new Date(o.createdAt).toISOString(),
      byAgent: o.createdBy?.type === "agent",
    };
  });
}

export async function getSetup(sellerId: Oid): Promise<{ steps: SetupStep[]; hasOrders: boolean }> {
  await connectDB();
  const seller = oid(sellerId);
  const [products, channels, orders] = await Promise.all([
    Product.countDocuments({ sellerId: seller, archivedAt: null }),
    Channel.countDocuments({ sellerId: seller, status: "connected" }),
    Order.countDocuments({ sellerId: seller }).limit(1),
  ]);
  return {
    hasOrders: orders > 0,
    steps: [
      { key: "product", title: "Add your first product", description: "Price, stock and a photo — your AI agent sells from this list.", href: "/dashboard/products?action=new", done: products > 0 },
      { key: "channel", title: "Connect WhatsApp", description: "Let customers order on chat. Instagram works too.", href: "/dashboard/channels/whatsapp", done: channels > 0 },
      { key: "order", title: "Create your first order", description: "Add an order you got by phone or in person.", href: "/dashboard/orders/new", done: orders > 0 },
    ],
  };
}

export async function getHome(sellerId: Oid, range: HomeRange = "7d", now = new Date()): Promise<HomeDTO> {
  await connectDB();
  const r = resolveRange({ range }, now);
  const [setup, sales, todaySales, top, recentOrders, money] = await Promise.all([
    getSetup(sellerId),
    getSalesReport(sellerId, r, now),
    range === "today" ? Promise.resolve(null) : getSalesReport(sellerId, { range: "today" }, now),
    getTopProducts(sellerId, r, 5),
    getRecentOrders(sellerId, 6),
    getMoneyReport(sellerId, { range: "today" }, now),
  ]);
  const attention = await getAttention(sellerId, now, money.codOverdue);
  const t = (todaySales ?? sales).totals;
  return {
    range: sales.range,
    today: { orders: t.orders.value, ordersValue: t.ordersValue.value },
    isNew: !setup.hasOrders,
    setup: setup.steps,
    attention,
    stats: { ordersValue: sales.totals.ordersValue, deliveredSales: sales.totals.deliveredSales, orders: sales.totals.orders, aov: sales.totals.aov },
    series: sales.series,
    recentOrders,
    topProducts: top.byRevenue,
  };
}
