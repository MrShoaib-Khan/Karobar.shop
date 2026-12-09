import { Types } from "mongoose";

import { ORDER_CHANNEL_LABELS } from "@/constants/channels";
import { ORDER_STATUS_LABELS } from "@/constants/orders";
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from "@/constants/payments";
import { connectDB } from "@/lib/db";
import { Order, type IOrder } from "@/models/Order";
import { orderListQuerySchema, type OrderListFilters } from "@/validators/orders";

import { buildOrderFilter } from "./filters";
import { addressLine, displayPhone, itemLabel, pkToday } from "./format";

export const CSV_EXPORT_LIMIT = 10_000;

/** Quotes a CSV cell and neutralises spreadsheet formulas (=, +, -, @ at the start). */
export function csvCell(value: string | number | null | undefined): string {
  let s = value == null ? "" : String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

const HEADERS = [
  "Order",
  "Date",
  "Status",
  "Customer",
  "Phone",
  "Address",
  "City",
  "Items",
  "Quantity",
  "Subtotal",
  "Delivery",
  "Discount",
  "Total",
  "Payment method",
  "Payment status",
  "Channel",
];

/** CSV (with BOM, CRLF) of the orders matching the list filters, newest first, max 10,000 rows. */
export async function exportOrdersCsv(sellerId: Types.ObjectId | string, filters: OrderListFilters = {}): Promise<{ filename: string; csv: string; count: number }> {
  const q = orderListQuerySchema.parse({ ...filters, page: 1, limit: 1 });
  await connectDB();
  const rows = await Order.find(buildOrderFilter(sellerId, q), { auditLog: 0, notes: 0, statusHistory: 0 })
    .sort({ createdAt: -1, _id: -1 })
    .limit(CSV_EXPORT_LIMIT)
    .lean<IOrder[]>();

  const lines = [HEADERS.map(csvCell).join(",")];
  for (const o of rows) {
    lines.push(
      [
        o.orderNumber,
        new Date(o.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Karachi" }),
        ORDER_STATUS_LABELS[o.status],
        o.customerSnapshot?.name ?? "",
        displayPhone(o.customerSnapshot?.phone),
        addressLine({ ...o.shippingAddress, city: undefined }),
        o.shippingAddress?.city ?? "",
        (o.items ?? []).map((i) => `${i.quantity}x ${itemLabel(i)}`).join("; "),
        (o.items ?? []).reduce((n, i) => n + i.quantity, 0),
        o.subtotal,
        o.shippingFee ?? 0,
        o.discount ?? 0,
        o.total,
        PAYMENT_METHOD_LABELS[o.paymentMethod],
        PAYMENT_STATUS_LABELS[o.paymentStatus],
        ORDER_CHANNEL_LABELS[o.channel],
      ]
        .map(csvCell)
        .join(",")
    );
  }
  return { filename: `orders-${pkToday()}.csv`, csv: `﻿${lines.join("\r\n")}\r\n`, count: rows.length };
}
