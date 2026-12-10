/**
 * COD remittances: a courier pays the seller for delivered COD parcels. Matching settles pending
 * `cod_expected` entries into `cod_received` and flags the differences for follow-up:
 * short-paid, over-paid, extra (not expected) and missing (due but not in the statement).
 */
import Papa from "papaparse";
import type { ClientSession, Types } from "mongoose";

import { COURIER_INFO, type Courier } from "@/constants/couriers";
import { HttpError, badRequest, notFound, paginated, toObjectId } from "@/lib/api";
import type { Actor } from "@/lib/audit";
import { connectDB } from "@/lib/db";
import { CodRemittance, type ICodRemittance, type IRemittanceLine, type RemittanceLineResult } from "@/models/CodRemittance";
import { LedgerEntry, type ILedgerEntry } from "@/models/LedgerEntry";
import { Order, type IOrder } from "@/models/Order";
import { Shipment } from "@/models/Shipment";
import type { RemittanceDTO, RemittanceLineDTO, RemittancePreviewDTO } from "@/types/payments";
import { remittanceSchema, type RemittanceInput, type StatementRow } from "@/validators/payments";

import { runInTransaction } from "../inventory/transaction";
import { recordPayment } from "../payments/record";

import { addLedgerEntry, codDueAt, ledgerLookups, oid, outstandingOf, toActorDoc, trackingFor } from "./entries";
import { parseRupees, pkDayEnd, pkDayStart } from "./labels";

type Oid = Types.ObjectId | string;

// ---------------------------------------------------------------------------
// Statement CSV
// ---------------------------------------------------------------------------

const TRACKING_HEADER = /track|consignment|\bcn\b|cn ?no|awb|booking ?(no|id)|parcel/i;
const AMOUNT_HEADER = /amount|cod|collect|remit|paid|value/i;

export const normalizeTracking = (s: string) => s.replace(/\s+/g, "").toUpperCase();

/**
 * Reads a courier statement: any CSV with a tracking-number column (tracking / CN / consignment /
 * AWB) and an amount column (amount / COD / collected). Amounts like "Rs 2,450" are accepted.
 */
export function parseStatementCsv(text: string): { rows: StatementRow[]; errors: { row: number; message: string }[] } {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), { header: true, skipEmptyLines: false, transformHeader: (h) => h.trim() });
  const headers = parsed.meta.fields ?? [];
  const trackingKey = headers.find((h) => TRACKING_HEADER.test(h));
  const amountKey = headers.find((h) => h !== trackingKey && /amount/i.test(h)) ?? headers.find((h) => h !== trackingKey && AMOUNT_HEADER.test(h));
  if (!trackingKey || !amountKey) {
    return { rows: [], errors: [{ row: 1, message: "Couldn't find the tracking number and amount columns. Use headers like \"Tracking number\" and \"Amount\"." }] };
  }
  const rows: StatementRow[] = [];
  const errors: { row: number; message: string }[] = [];
  parsed.data.forEach((r, i) => {
    const rowNo = i + 2; // header is row 1
    const tracking = normalizeTracking(String(r[trackingKey] ?? ""));
    const rawAmount = r[amountKey];
    if (!tracking && !String(rawAmount ?? "").trim()) return;
    if (!tracking) return void errors.push({ row: rowNo, message: "Tracking number is missing" });
    const amount = parseRupees(rawAmount);
    if (!Number.isFinite(amount) || amount < 0) return void errors.push({ row: rowNo, message: `"${rawAmount ?? ""}" isn't an amount` });
    rows.push({ trackingNumber: tracking.slice(0, 60), amount });
  });
  return { rows, errors };
}

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

interface DraftLine {
  result: RemittanceLineResult;
  trackingNumber: string | null;
  orderId: Types.ObjectId | null;
  orderNumber: string | null;
  shipmentId: Types.ObjectId | null;
  ledgerEntryId: Types.ObjectId | null;
  expected: number;
  received: number;
  entry?: ILedgerEntry;
}

interface MatchResult {
  courier: Courier;
  remittedAt: string;
  source: "manual" | "csv";
  lines: DraftLine[];
  csvErrors: { row: number; message: string }[];
  statedAmount: number | null;
}

const resultFor = (expected: number, received: number): RemittanceLineResult => (received === expected ? "matched" : received < expected ? "short" : "over");

async function matchRemittance(sellerId: Oid, input: RemittanceInput, session?: ClientSession): Promise<MatchResult> {
  const sid = oid(sellerId);
  const opts = { session: session ?? undefined };
  const base = { courier: input.courier, remittedAt: input.remittedAt, csvErrors: [] as { row: number; message: string }[], statedAmount: input.amount ?? null };

  // Hand-picked parcels.
  if (input.lines?.length) {
    const ids = input.lines.map((l) => oid(l.ledgerEntryId));
    const entries = await LedgerEntry.find({ _id: { $in: ids }, sellerId: sid, type: "cod_expected", status: "pending" }, null, opts).lean<ILedgerEntry[]>();
    const byId = new Map(entries.map((e) => [e._id.toString(), e]));
    const lookups = await ledgerLookups(entries, session);
    const seen = new Set<string>();
    const lines: DraftLine[] = input.lines.map((l, i) => {
      const entry = byId.get(l.ledgerEntryId);
      if (!entry || seen.has(l.ledgerEntryId)) throw badRequest("Some parcels are already paid or don't exist — refresh and try again", { [`lines.${i}.ledgerEntryId`]: ["Already paid or not found"] }, "UNKNOWN_PARCEL");
      if (entry.courier && entry.courier !== input.courier) throw badRequest(`A parcel you picked was sent with ${COURIER_INFO[entry.courier].name}`, { [`lines.${i}.ledgerEntryId`]: ["Different courier"] }, "WRONG_COURIER");
      seen.add(l.ledgerEntryId);
      const expected = outstandingOf(entry);
      return {
        result: resultFor(expected, l.amount),
        trackingNumber: trackingFor(entry, lookups),
        orderId: entry.orderId ?? null,
        orderNumber: entry.orderId ? lookups.orders.get(entry.orderId.toString())?.orderNumber ?? null : null,
        shipmentId: entry.shipmentId ?? null,
        ledgerEntryId: entry._id,
        expected,
        received: l.amount,
        entry,
      };
    });
    return { ...base, source: "manual", lines };
  }

  // Courier statement: match by tracking number.
  const { rows, errors } = parseStatementCsv(input.csv ?? "");
  if (!rows.length) throw new HttpError(400, errors[0]?.message ?? "The statement has no rows", { code: "EMPTY_STATEMENT", errors: { csv: [errors[0]?.message ?? "No rows found"] } });

  const pending = await LedgerEntry.find({ sellerId: sid, type: "cod_expected", status: "pending", courier: input.courier }, null, opts).lean<ILedgerEntry[]>();
  const lookups = await ledgerLookups(pending, session);
  const byTracking = new Map<string, ILedgerEntry>();
  for (const e of pending) {
    const t = trackingFor(e, lookups) ?? e.reference;
    if (t) byTracking.set(normalizeTracking(t), e);
  }

  const used = new Set<string>();
  const lines: DraftLine[] = [];
  const unknown: string[] = [];
  for (const row of rows) {
    const entry = byTracking.get(row.trackingNumber);
    if (!entry || used.has(entry._id.toString())) {
      unknown.push(row.trackingNumber);
      lines.push({ result: "extra", trackingNumber: row.trackingNumber, orderId: null, orderNumber: null, shipmentId: null, ledgerEntryId: null, expected: 0, received: row.amount });
      continue;
    }
    used.add(entry._id.toString());
    const expected = outstandingOf(entry);
    lines.push({
      result: resultFor(expected, row.amount),
      trackingNumber: row.trackingNumber,
      orderId: entry.orderId ?? null,
      orderNumber: entry.orderId ? lookups.orders.get(entry.orderId.toString())?.orderNumber ?? null : null,
      shipmentId: entry.shipmentId ?? null,
      ledgerEntryId: entry._id,
      expected,
      received: row.amount,
      entry,
    });
  }

  // Name the order behind an "extra" parcel when we know it (e.g. paid twice).
  if (unknown.length) {
    const ships = await Shipment.find({ sellerId: sid, trackingNumber: { $in: unknown } }, { trackingNumber: 1, orderId: 1 }, opts).lean();
    const orders = await Order.find({ sellerId: sid, _id: { $in: ships.map((s) => s.orderId) } }, { orderNumber: 1 }, opts).lean();
    for (const line of lines.filter((l) => l.result === "extra")) {
      const ship = ships.find((s) => s.trackingNumber && normalizeTracking(s.trackingNumber) === line.trackingNumber);
      const order = ship && orders.find((o) => o._id.equals(ship.orderId));
      if (order) {
        line.orderId = order._id;
        line.orderNumber = order.orderNumber;
      }
    }
  }

  // Due by the statement date but not paid in it.
  const cutoff = pkDayEnd(input.remittedAt);
  for (const e of pending) {
    if (used.has(e._id.toString())) continue;
    const due = codDueAt(e);
    if (!due || due > cutoff) continue;
    lines.push({
      result: "missing",
      trackingNumber: trackingFor(e, lookups),
      orderId: e.orderId ?? null,
      orderNumber: e.orderId ? lookups.orders.get(e.orderId.toString())?.orderNumber ?? null : null,
      shipmentId: e.shipmentId ?? null,
      ledgerEntryId: e._id,
      expected: outstandingOf(e),
      received: 0,
      entry: e,
    });
  }

  return { ...base, source: "csv", lines, csvErrors: errors };
}

function totalsOf(lines: Pick<DraftLine, "result" | "expected" | "received">[]) {
  const t = { received: 0, expected: 0, matched: 0, short: 0, over: 0, extra: 0, missing: 0 };
  for (const l of lines) {
    t.received += l.received;
    t.expected += l.expected;
    t[l.result] += 1;
  }
  return t;
}

function lineDTO(l: DraftLine | IRemittanceLine, index: number): RemittanceLineDTO {
  const saved = "_id" in l ? (l as IRemittanceLine) : null;
  return {
    id: saved ? saved._id.toString() : `draft-${index}`,
    result: l.result,
    trackingNumber: l.trackingNumber ?? null,
    orderId: l.orderId?.toString() ?? null,
    orderNumber: l.orderNumber ?? null,
    ledgerEntryId: l.ledgerEntryId?.toString() ?? null,
    expected: l.expected,
    received: l.received,
    difference: l.received - l.expected,
    resolved: saved ? saved.resolved : l.result === "matched",
    resolution: saved?.resolution ?? null,
  };
}

function previewDTO(m: MatchResult): RemittancePreviewDTO {
  const totals = totalsOf(m.lines);
  return {
    courier: m.courier,
    remittedAt: m.remittedAt,
    lines: m.lines.map(lineDTO),
    totals,
    totalDifference: m.statedAmount === null ? null : m.statedAmount - totals.received,
    csvErrors: m.csvErrors,
  };
}

/** Dry run: what recording this remittance would settle and flag. */
export async function previewRemittance(sellerId: Oid, raw: unknown): Promise<RemittancePreviewDTO> {
  await connectDB();
  const input = remittanceSchema.parse(raw);
  return previewDTO(await matchRemittance(sellerId, input));
}

export function toRemittanceDTO(r: ICodRemittance): RemittanceDTO {
  const totals = totalsOf(r.lines);
  return {
    id: r._id.toString(),
    courier: r.courier,
    remittedAt: r.remittedAt.toISOString().slice(0, 10),
    amount: r.amount,
    reference: r.reference ?? null,
    source: r.source,
    openIssues: r.openIssues,
    lines: r.lines.map(lineDTO),
    totals,
    totalDifference: null,
    csvErrors: [],
    createdAt: r.createdAt.toISOString(),
  };
}

/**
 * Records a courier remittance in one transaction: settles matched / short / over parcels
 * (`cod_expected.settledAmount`, fully paid → `settled`), writes a `cod_received` credit per paid
 * line (extras too — the money arrived), marks the shipment's COD as remitted, applies the money
 * to COD orders through `recordPayment` (no second ledger entry) and saves the mismatches.
 */
export async function recordRemittance(sellerId: Oid, raw: unknown, actor: Actor): Promise<RemittanceDTO> {
  await connectDB();
  const input = remittanceSchema.parse(raw);
  return runInTransaction(async (session) => {
    const match = await matchRemittance(sellerId, input, session);
    const remittedAt = new Date(pkDayStart(input.remittedAt).getTime() + 12 * 60 * 60 * 1000);
    const received = match.lines.reduce((n, l) => n + l.received, 0);
    const [remittance] = await CodRemittance.create(
      [
        {
          sellerId: oid(sellerId),
          courier: input.courier,
          remittedAt,
          amount: received,
          reference: input.reference ?? null,
          source: match.source,
          lines: match.lines.map(({ entry: _entry, ...l }) => ({ ...l, resolved: l.result === "matched", resolvedAt: l.result === "matched" ? remittedAt : null })), // eslint-disable-line @typescript-eslint/no-unused-vars
          openIssues: match.lines.filter((l) => l.result !== "matched").length,
          createdBy: toActorDoc(actor),
        },
      ],
      { session }
    );

    for (const line of match.lines) {
      if (line.received <= 0) continue;
      const entry = line.entry;
      if (entry && line.result !== "missing") {
        const settledAmount = Math.min(entry.amount, (entry.settledAmount ?? 0) + line.received);
        const fullyPaid = settledAmount >= entry.amount;
        await LedgerEntry.updateOne(
          { _id: entry._id, sellerId: oid(sellerId), status: "pending" },
          { $set: { settledAmount, remittanceId: remittance._id, ...(fullyPaid ? { status: "settled", settledAt: remittedAt } : {}) } },
          { session }
        );
        if (fullyPaid && entry.shipmentId) {
          await Shipment.updateOne(
            { _id: entry.shipmentId, sellerId: oid(sellerId) },
            { $set: { "codRemittance.status": "remitted", "codRemittance.remittedAt": remittedAt, "codRemittance.amount": settledAmount, "codRemittance.reference": input.reference ?? null } },
            { session }
          );
        }
      }
      await addLedgerEntry(
        sellerId,
        {
          type: "cod_received",
          direction: "credit",
          amount: line.received,
          orderId: line.orderId,
          shipmentId: line.shipmentId,
          remittanceId: remittance._id,
          courier: input.courier,
          reference: input.reference ?? null,
          description: line.result === "extra" ? `Not expected: ${line.trackingNumber ?? "parcel"}` : `${COURIER_INFO[input.courier].name} COD${line.orderNumber ? ` for ${line.orderNumber}` : ""}`,
          occurredAt: remittedAt,
          metadata: { trackingNumber: line.trackingNumber, result: line.result },
        },
        actor,
        { session }
      );
      // The customer paid the rider: apply it to a COD order that isn't marked paid yet.
      if (line.orderId && line.result !== "extra") {
        const order = await Order.findOne({ _id: line.orderId, sellerId: oid(sellerId) }, { paymentMethod: 1, total: 1, amountPaid: 1 }, { session }).lean<IOrder>();
        const due = order ? Math.max(0, order.total - (order.amountPaid ?? 0)) : 0;
        if (order && order.paymentMethod === "cod" && due > 0) {
          await recordPayment(
            sellerId,
            order._id,
            { amount: Math.min(due, line.received), method: "cod", reference: input.reference ?? line.trackingNumber ?? null, provider: input.courier },
            actor,
            { session, skipLedger: true, now: remittedAt }
          );
        }
      }
    }

    return { ...toRemittanceDTO(remittance.toObject() as ICodRemittance), totalDifference: match.statedAmount === null ? null : match.statedAmount - received, csvErrors: match.csvErrors };
  });
}

export async function listRemittances(sellerId: Oid, query: { page?: number; limit?: number; open?: boolean } = {}) {
  await connectDB();
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(50, Math.max(1, query.limit ?? 10));
  const filter = { sellerId: oid(sellerId), ...(query.open ? { openIssues: { $gt: 0 } } : {}) };
  const [rows, total] = await Promise.all([
    CodRemittance.find(filter).sort({ remittedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean<ICodRemittance[]>(),
    CodRemittance.countDocuments(filter),
  ]);
  return paginated(rows.map(toRemittanceDTO), total, { page, limit });
}

/**
 * Closes a mismatch after follow-up. `writeOff` on a short / missing line stops expecting the
 * rest of that parcel's COD (its `cod_expected` is settled at what was actually paid).
 */
export async function resolveRemittanceLine(sellerId: Oid, remittanceId: string, input: { lineId: string; resolution: string; writeOff?: boolean }, actor: Actor): Promise<RemittanceDTO> {
  await connectDB();
  return runInTransaction(async (session) => {
    const remittance = await CodRemittance.findOne({ _id: toObjectId(remittanceId, "Remittance"), sellerId: oid(sellerId) }, null, { session }).lean<ICodRemittance>();
    if (!remittance) throw notFound("Remittance not found");
    const line = remittance.lines.find((l) => l._id.toString() === input.lineId);
    if (!line) throw notFound("Line not found");
    if (line.resolved) throw new HttpError(409, "This line is already resolved", { code: "ALREADY_RESOLVED" });
    const now = new Date();
    const marked = await CodRemittance.updateOne(
      { _id: remittance._id, lines: { $elemMatch: { _id: line._id, resolved: { $ne: true } } } },
      { $set: { "lines.$.resolved": true, "lines.$.resolvedAt": now, "lines.$.resolution": input.resolution }, $inc: { openIssues: -1 } },
      { session }
    );
    if (marked.modifiedCount === 0) throw new HttpError(409, "This line is already resolved", { code: "ALREADY_RESOLVED" });
    if (input.writeOff && line.ledgerEntryId && (line.result === "short" || line.result === "missing")) {
      await LedgerEntry.updateOne(
        { _id: line.ledgerEntryId, sellerId: oid(sellerId), type: "cod_expected", status: "pending" },
        [
          {
            $set: {
              status: "settled",
              settledAt: now,
              metadata: { $mergeObjects: [{ $ifNull: ["$metadata", {}] }, { $literal: { writtenOff: true, writeOffNote: input.resolution, writtenOffBy: toActorDoc(actor) } }] },
            },
          },
        ],
        { session, updatePipeline: true }
      );
    }
    const updated = await CodRemittance.findById(remittance._id, null, { session }).lean<ICodRemittance>();
    return toRemittanceDTO(updated!);
  });
}
