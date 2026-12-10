import { Types, type ClientSession } from "mongoose";

import { COURIER_INFO, type Courier } from "@/constants/couriers";
import type { LedgerDirection, LedgerEntryType, LedgerStatus } from "@/constants/ledger";
import type { Actor } from "@/lib/audit";
import { LedgerEntry, type ILedgerEntry } from "@/models/LedgerEntry";
import { Order } from "@/models/Order";
import type { IActor } from "@/models/shared";
import { Shipment } from "@/models/Shipment";
import type { LedgerEntryDTO } from "@/types/payments";

type Oid = Types.ObjectId | string;
export const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);

const DAY_MS = 24 * 60 * 60 * 1000;

export function toActorDoc(actor: Actor): IActor {
  const raw = actor.id?.toString() ?? "";
  const id = /^[0-9a-f]{24}$/i.test(raw) ? new Types.ObjectId(raw) : null;
  return { type: actor.type, id, ...(actor.name ? { name: actor.name } : {}) };
}

export interface NewLedgerEntry {
  type: LedgerEntryType;
  direction: LedgerDirection;
  amount: number;
  status?: LedgerStatus;
  orderId?: Oid | null;
  shipmentId?: Oid | null;
  paymentId?: Oid | null;
  refundId?: Oid | null;
  remittanceId?: Oid | null;
  courier?: Courier | null;
  reference?: string | null;
  description?: string;
  occurredAt?: Date;
  dueAt?: Date | null;
  metadata?: Record<string, unknown> | null;
}

/** Writes one ledger entry (joins `session` when given). Settled entries get `settledAt`. */
export async function addLedgerEntry(sellerId: Oid, entry: NewLedgerEntry, actor: Actor, options: { session?: ClientSession | null } = {}) {
  const status = entry.status ?? "settled";
  const occurredAt = entry.occurredAt ?? new Date();
  const [doc] = await LedgerEntry.create(
    [
      {
        ...entry,
        sellerId: oid(sellerId),
        orderId: entry.orderId ? oid(entry.orderId) : null,
        shipmentId: entry.shipmentId ? oid(entry.shipmentId) : null,
        paymentId: entry.paymentId ? oid(entry.paymentId) : null,
        refundId: entry.refundId ? oid(entry.refundId) : null,
        remittanceId: entry.remittanceId ? oid(entry.remittanceId) : null,
        status,
        occurredAt,
        settledAt: status === "settled" ? occurredAt : null,
        createdBy: toActorDoc(actor),
      },
    ],
    { session: options.session ?? undefined }
  );
  return doc;
}

/** When a COD amount is due from the courier: the entry's own due date, else occurred + payout cycle. */
export function codDueAt(entry: Pick<ILedgerEntry, "dueAt" | "occurredAt" | "courier">): Date | null {
  if (entry.dueAt) return new Date(entry.dueAt);
  const days = entry.courier ? COURIER_INFO[entry.courier]?.payoutCycleDays : null;
  return days ? new Date(new Date(entry.occurredAt).getTime() + days * DAY_MS) : null;
}

export function outstandingOf(entry: Pick<ILedgerEntry, "type" | "status" | "amount" | "settledAmount">): number {
  if (entry.type !== "cod_expected" || entry.status !== "pending") return 0;
  return Math.max(0, entry.amount - (entry.settledAmount ?? 0));
}

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);

/** Order numbers + tracking numbers for a batch of entries (one query each). */
export async function ledgerLookups(entries: Pick<ILedgerEntry, "orderId" | "shipmentId">[], session?: ClientSession | null) {
  const orderIds = [...new Set(entries.map((e) => e.orderId?.toString()).filter(Boolean) as string[])];
  const shipmentIds = [...new Set(entries.map((e) => e.shipmentId?.toString()).filter(Boolean) as string[])];
  const [orders, shipments] = await Promise.all([
    orderIds.length ? Order.find({ _id: { $in: orderIds.map(oid) } }, { orderNumber: 1, trackingNumber: 1, customerSnapshot: 1 }, { session: session ?? undefined }).lean() : [],
    shipmentIds.length ? Shipment.find({ _id: { $in: shipmentIds.map(oid) } }, { trackingNumber: 1 }, { session: session ?? undefined }).lean() : [],
  ]);
  return {
    orders: new Map(orders.map((o) => [o._id.toString(), o])),
    shipments: new Map(shipments.map((s) => [s._id.toString(), s])),
  };
}

export type LedgerLookups = Awaited<ReturnType<typeof ledgerLookups>>;

export function trackingFor(entry: Pick<ILedgerEntry, "orderId" | "shipmentId" | "reference" | "type">, lookups: LedgerLookups): string | null {
  const fromShipment = entry.shipmentId ? lookups.shipments.get(entry.shipmentId.toString())?.trackingNumber : null;
  const fromOrder = entry.orderId ? lookups.orders.get(entry.orderId.toString())?.trackingNumber : null;
  return fromShipment || fromOrder || null;
}

export function toLedgerDTO(e: ILedgerEntry, lookups: LedgerLookups, now = new Date()): LedgerEntryDTO {
  const due = e.type === "cod_expected" ? codDueAt(e) : e.dueAt ?? null;
  const outstanding = outstandingOf(e);
  return {
    id: e._id.toString(),
    type: e.type,
    direction: e.direction,
    amount: e.amount,
    status: e.status,
    orderId: e.orderId?.toString() ?? null,
    orderNumber: e.orderId ? lookups.orders.get(e.orderId.toString())?.orderNumber ?? null : null,
    courier: e.courier ?? null,
    trackingNumber: trackingFor(e, lookups),
    reference: e.reference ?? null,
    description: e.description ?? null,
    occurredAt: iso(e.occurredAt)!,
    dueAt: iso(due),
    settledAt: iso(e.settledAt),
    settledAmount: e.settledAmount ?? 0,
    outstanding,
    overdue: outstanding > 0 && due !== null && due.getTime() < now.getTime(),
  };
}
