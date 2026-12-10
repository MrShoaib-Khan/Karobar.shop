/** CSV export for each report (one table per report, the same numbers the Reports page shows). */
import type { Types } from "mongoose";

import { csvCell } from "@/services/orders/csv";

import type { RangeInput } from "./range";
import { getReport, type ReportName } from "./reports";

const EXPORT_LIMIT = 1000;

function toCsv(headers: string[], rows: (string | number | null)[][]): string {
  return [headers, ...rows].map((r) => r.map((c) => csvCell(c)).join(",")).join("\r\n") + "\r\n";
}

export async function exportReportCsv(sellerId: Types.ObjectId | string, name: ReportName, input: RangeInput, now = new Date()): Promise<{ csv: string; filename: string }> {
  const opts = { limit: EXPORT_LIMIT };
  let headers: string[] = [];
  let rows: (string | number | null)[][] = [];
  let range = "";

  switch (name) {
    case "sales": {
      const r = await getReport(sellerId, "sales", input, now, opts);
      range = `${r.range.fromDay}_${r.range.toDay}`;
      headers = ["Period", "Orders", "Orders value (Rs)", "Delivered sales (Rs)", "Average order (Rs)", "Previous orders value (Rs)"];
      rows = r.series.map((p) => [p.key, p.orders, p.ordersValue, p.deliveredSales, p.aov, p.prevOrdersValue]);
      break;
    }
    case "orders": {
      const r = await getReport(sellerId, "orders", input, now, opts);
      range = `${r.range.fromDay}_${r.range.toDay}`;
      headers = ["Group", "Name", "Orders", "Orders value (Rs)", "Previous period orders"];
      rows = [
        ...r.byStatus.map((x) => ["Status", x.label, x.count, x.value, x.previousCount]),
        ...r.byChannel.map((x) => ["Channel", x.label, x.count, x.value, x.previousCount]),
        ...r.byPayment.map((x) => ["Payment method", x.label, x.count, x.value, x.previousCount]),
      ];
      break;
    }
    case "products": {
      const r = await getReport(sellerId, "products", input, now, opts);
      range = `${r.range.fromDay}_${r.range.toDay}`;
      headers = ["Product", "Units sold", "Revenue (Rs)", "Orders", "Previous revenue (Rs)", "Previous units"];
      rows = r.topByRevenue.map((p) => [p.name, p.units, p.revenue, p.orders, p.previousRevenue, p.previousUnits]);
      break;
    }
    case "customers": {
      const r = await getReport(sellerId, "customers", input, now, opts);
      range = `${r.range.fromDay}_${r.range.toDay}`;
      headers = ["Customer", "Type", "Orders", "Orders value (Rs)"];
      rows = r.topCustomers.map((c) => [c.name, c.isNew ? "New" : "Returning", c.orders, c.value]);
      break;
    }
    case "agent": {
      const r = await getReport(sellerId, "agent", input, now, opts);
      range = `${r.range.fromDay}_${r.range.toDay}`;
      headers = ["Period", "Customer messages", "AI replies", "Orders booked by AI"];
      rows = r.series.map((p) => [p.key, p.customerMessages, p.aiMessages, p.aiOrders]);
      break;
    }
    case "shipping": {
      const r = await getReport(sellerId, "shipping", input, now, opts);
      range = `${r.range.fromDay}_${r.range.toDay}`;
      headers = ["Courier", "Parcels booked", "Delivered", "Returned", "Return rate %", "Avg delivery days", "Avg shipping cost (Rs)", "Total shipping cost (Rs)"];
      rows = r.couriers.map((c) => [c.name, c.booked, c.delivered, c.returned, c.rtoRate, c.avgDeliveryDays, c.avgCost, c.totalCost]);
      break;
    }
    case "money": {
      const r = await getReport(sellerId, "money", input, now, opts);
      range = `${r.range.fromDay}_${r.range.toDay}`;
      const p = r.period;
      const q = r.previous;
      headers = ["Item", "This period (Rs)", "Previous period (Rs)"];
      rows = [
        ["COD received", p.codReceived, q.codReceived],
        ["Online payments received", p.prepaidReceived, q.prepaidReceived],
        ["Shipping charges", p.shippingCharges, q.shippingCharges],
        ["Return charges", p.returnCharges, q.returnCharges],
        ["Refunds", p.refunds, q.refunds],
        ["Platform fees", p.platformFees, q.platformFees],
        ["Net payable", p.netPayable, q.netPayable],
        ["COD still with couriers (all time)", r.codOutstanding, null],
        ["COD overdue (all time)", r.codOverdue, null],
      ];
      break;
    }
  }
  return { csv: toCsv(headers, rows), filename: `karobar-${name}-${range}.csv` };
}
