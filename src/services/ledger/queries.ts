import type { Types } from "mongoose";

import { COURIER_INFO, type Courier } from "@/constants/couriers";
import type { LedgerEntryType } from "@/constants/ledger";
import { escapeRegex, paginated } from "@/lib/api";
import { connectDB } from "@/lib/db";
import { CodRemittance } from "@/models/CodRemittance";
import { LedgerEntry, type ILedgerEntry } from "@/models/LedgerEntry";
import { Order } from "@/models/Order";
import { Shipment } from "@/models/Shipment";
import { csvCell } from "@/services/orders/csv";
import type { CodCollectionsDTO, CodCourierGroupDTO, LedgerListDTO, LedgerSummaryDTO } from "@/types/payments";
import { ledgerQuerySchema, type LedgerQuery } from "@/validators/payments";

import { codDueAt, ledgerLookups, oid, outstandingOf, toLedgerDTO } from "./entries";
import { LEDGER_TYPE_LABELS, pkDayEnd, pkDayStart, pkMonthRange } from "./labels";

type Oid = Types.ObjectId | string;

/** Mongo filter for ledger list / export (seller-scoped). Search matches reference, description, order number or tracking number. */
async function buildLedgerFilter(sellerId: Oid, q: Partial<LedgerQuery>) {
  const filter: Record<string, unknown> = { sellerId: oid(sellerId) };
  if (q.type) filter.type = Array.isArray(q.type) ? { $in: q.type } : q.type;
  if (q.direction) filter.direction = q.direction;
  if (q.status) filter.status = q.status;
  if (q.courier) filter.courier = q.courier;
  if (q.from || q.to) {
    filter.occurredAt = {
      ...(q.from ? { $gte: pkDayStart(q.from) } : {}),
      ...(q.to ? { $lte: pkDayEnd(q.to) } : {}),
    };
  }
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), "i");
    const [orders, shipments] = await Promise.all([
      Order.find({ sellerId: oid(sellerId), $or: [{ orderNumber: rx }, { trackingNumber: rx }] }, { _id: 1 }).limit(200).lean(),
      Shipment.find({ sellerId: oid(sellerId), trackingNumber: rx }, { _id: 1 }).limit(200).lean(),
    ]);
    filter.$or = [
      { reference: rx },
      { description: rx },
      { orderId: { $in: orders.map((o) => o._id) } },
      { shipmentId: { $in: shipments.map((s) => s._id) } },
    ];
  }
  return filter;
}

/** Paginated ledger, newest first. */
export async function listLedger(sellerId: Oid, query: Partial<LedgerQuery> = {}): Promise<LedgerListDTO> {
  await connectDB();
  const q = ledgerQuerySchema.parse(query);
  const filter = await buildLedgerFilter(sellerId, q);
  const [rows, total] = await Promise.all([
    LedgerEntry.find(filter)
      .sort({ occurredAt: -1, _id: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean<ILedgerEntry[]>(),
    LedgerEntry.countDocuments(filter),
  ]);
  const lookups = await ledgerLookups(rows);
  return paginated(
    rows.map((r) => toLedgerDTO(r, lookups)),
    total,
    q
  );
}

export const LEDGER_EXPORT_LIMIT = 20_000;

/** CSV of the filtered ledger (no internal ids). */
export async function exportLedgerCsv(sellerId: Oid, query: Partial<LedgerQuery> = {}): Promise<string> {
  await connectDB();
  const q = ledgerQuerySchema.parse({ ...query, page: 1, limit: 1 });
  const filter = await buildLedgerFilter(sellerId, q);
  const rows = await LedgerEntry.find(filter).sort({ occurredAt: -1, _id: -1 }).limit(LEDGER_EXPORT_LIMIT).lean<ILedgerEntry[]>();
  const lookups = await ledgerLookups(rows);
  const header = ["Date", "Type", "In/Out", "Amount", "Status", "Order", "Courier", "Tracking", "Reference", "Description", "Due", "Outstanding"];
  const lines = rows.map((r) => {
    const d = toLedgerDTO(r, lookups);
    return [
      d.occurredAt.slice(0, 10),
      LEDGER_TYPE_LABELS[d.type],
      d.direction === "credit" ? "In" : "Out",
      d.direction === "credit" ? d.amount : -d.amount,
      d.status,
      d.orderNumber,
      d.courier ? COURIER_INFO[d.courier].name : "",
      d.trackingNumber,
      d.reference,
      d.description,
      d.dueAt?.slice(0, 10) ?? "",
      d.outstanding || "",
    ]
      .map(csvCell)
      .join(",");
  });
  return "﻿" + [header.map(csvCell).join(","), ...lines].join("\r\n") + "\r\n";
}

/**
 * Expected vs received for a date range (Pakistan days, default this month), over every entry
 * type — including refunds (3C) and shipping / return / weight charges (3A).
 *
 * Money in = settled credits (COD received, prepaid, claim payouts, credit adjustments);
 * money out = non-cancelled debits (refunds, delivery / return charges, weight differences,
 * Karobar fees, debit adjustments). `cod_expected` is shown as expected / outstanding only, and
 * payouts are shown separately: net payable = in − out; balance = net payable − payouts.
 */
export async function getLedgerSummary(sellerId: Oid, range: { from?: string; to?: string } = {}, now = new Date()): Promise<LedgerSummaryDTO> {
  await connectDB();
  const month = pkMonthRange(now);
  const from = range.from ?? month.from;
  const to = range.to ?? month.to;
  const rows = await LedgerEntry.find(
    { sellerId: oid(sellerId), status: { $ne: "cancelled" }, occurredAt: { $gte: pkDayStart(from), $lte: pkDayEnd(to) } },
    { type: 1, direction: 1, amount: 1, status: 1, settledAmount: 1, dueAt: 1, occurredAt: 1, courier: 1 }
  ).lean<ILedgerEntry[]>();
  return summarize(rows, from, to, now);
}

/** Pure summary over ledger rows (exported for tests). */
export function summarize(rows: Pick<ILedgerEntry, "type" | "direction" | "amount" | "status" | "settledAmount" | "dueAt" | "occurredAt" | "courier">[], from: string, to: string, now = new Date()): LedgerSummaryDTO {
  const s: LedgerSummaryDTO = {
    from,
    to,
    codExpected: 0,
    codReceived: 0,
    codOutstanding: 0,
    codOverdue: 0,
    prepaidReceived: 0,
    refunds: 0,
    shippingCharges: 0,
    returnCharges: 0,
    weightAdjustments: 0,
    platformFees: 0,
    claims: 0,
    adjustments: 0,
    totalIn: 0,
    totalOut: 0,
    netPayable: 0,
    payouts: 0,
    balance: 0,
  };
  const signedField: Partial<Record<LedgerEntryType, keyof LedgerSummaryDTO>> = {
    cod_received: "codReceived",
    prepaid_received: "prepaidReceived",
    refund: "refunds",
    shipping_charge: "shippingCharges",
    return_charge: "returnCharges",
    weight_adjustment: "weightAdjustments",
    platform_fee: "platformFees",
    claim: "claims",
    adjustment: "adjustments",
  };

  for (const e of rows) {
    if (e.status === "cancelled") continue;
    if (e.type === "cod_expected") {
      s.codExpected += e.amount;
      const outstanding = outstandingOf(e);
      s.codOutstanding += outstanding;
      const due = codDueAt(e);
      if (outstanding > 0 && due && due < now) s.codOverdue += outstanding;
      continue;
    }
    if (e.type === "payout") {
      s.payouts += e.direction === "debit" ? e.amount : -e.amount;
      continue;
    }
    // Credits count once the money has arrived; debits count as soon as they're owed.
    if (e.direction === "credit" && e.status !== "settled") continue;
    const signed = e.direction === "credit" ? e.amount : -e.amount;
    if (signed > 0) s.totalIn += signed;
    else s.totalOut += -signed;
    const field = signedField[e.type];
    if (!field) continue;
    // Charges / refunds / fees / weight differences are reported as amounts out (a credit lowers
    // them); money-in types (COD, prepaid, claims, adjustments) keep the credit-positive sign.
    const outField = field === "refunds" || field === "shippingCharges" || field === "returnCharges" || field === "platformFees" || field === "weightAdjustments";
    (s[field] as number) += outField ? -signed : signed;
  }
  s.netPayable = s.totalIn - s.totalOut;
  s.balance = s.netPayable - s.payouts;
  return s;
}

/** Pending COD (`cod_expected`) by courier with due dates and overdue amounts. */
export async function getCodCollections(sellerId: Oid, filters: { courier?: Courier; overdue?: boolean } = {}, now = new Date()): Promise<CodCollectionsDTO> {
  await connectDB();
  const rows = await LedgerEntry.find({ sellerId: oid(sellerId), type: "cod_expected", status: "pending", ...(filters.courier ? { courier: filters.courier } : {}) })
    .sort({ dueAt: 1, occurredAt: 1 })
    .limit(2000)
    .lean<ILedgerEntry[]>();
  const lookups = await ledgerLookups(rows);
  const all = rows.map((r) => toLedgerDTO(r, lookups, now)).filter((d) => d.outstanding > 0);
  all.sort((a, b) => (a.dueAt ?? "9").localeCompare(b.dueAt ?? "9"));

  const groups = new Map<string, CodCourierGroupDTO>();
  for (const d of all) {
    const key = d.courier ?? "none";
    const g =
      groups.get(key) ??
      ({
        courier: d.courier,
        courierName: d.courier ? COURIER_INFO[d.courier].name : "No courier",
        payoutCycleDays: d.courier ? COURIER_INFO[d.courier].payoutCycleDays : null,
        parcels: 0,
        outstanding: 0,
        overdueParcels: 0,
        overdueAmount: 0,
        nextDueAt: null,
      } satisfies CodCourierGroupDTO);
    g.parcels += 1;
    g.outstanding += d.outstanding;
    if (d.overdue) {
      g.overdueParcels += 1;
      g.overdueAmount += d.outstanding;
    } else if (d.dueAt && (!g.nextDueAt || d.dueAt < g.nextDueAt)) {
      g.nextDueAt = d.dueAt;
    }
    groups.set(key, g);
  }
  const couriers = [...groups.values()].sort((a, b) => b.overdueAmount - a.overdueAmount || b.outstanding - a.outstanding);
  const items = filters.overdue ? all.filter((d) => d.overdue) : all;
  const openIssues = await CodRemittance.countDocuments({ sellerId: oid(sellerId), openIssues: { $gt: 0 } });
  return {
    totals: {
      parcels: all.length,
      outstanding: all.reduce((n, d) => n + d.outstanding, 0),
      overdueParcels: all.filter((d) => d.overdue).length,
      overdueAmount: all.filter((d) => d.overdue).reduce((n, d) => n + d.outstanding, 0),
    },
    couriers,
    items,
    openIssues,
  };
}
