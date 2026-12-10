/**
 * Tracking: courier events (webhook, cron sync, mock "advance") → Shipment.trackingEvents
 * (idempotent) → order transitions through the order service (actor system):
 *   picked up / in transit / out for delivery → shipped
 *   delivered → delivered (+ cod_expected in the ledger)
 *   refused / undelivered / "Ready for Return" → return_initiated + seller notification
 *     "Order KRB-123 failed delivery. Re-attempt or accept return?"
 *   returned to shipper → returned (order service restocks; return_charge in the ledger)
 *   courier-billed weight > declared → weight_adjustment
 */
import type { ClientSession } from "mongoose";

import { courierName, type Courier, type ShipmentStatus } from "@/constants/couriers";
import { canTransition, type OrderStatus } from "@/constants/orders";
import { HttpError } from "@/lib/api";
import { auditEntry, type Actor } from "@/lib/audit";
import { MOCK_RAW_STATUS, getCourierAdapter, nextMockStatus, type CourierEvent } from "@/lib/couriers";
import { connectDB } from "@/lib/db";
import { Notification } from "@/models/Notification";
import { Order, type IOrder } from "@/models/Order";
import { Shipment, type IShipment, type ITrackingEvent } from "@/models/Shipment";
import { runInTransaction } from "@/services/inventory";
import { transitionOrder } from "@/services/orders";

import { resolveCity } from "./cities";
import { SHIPPING_ERROR_CODES, SYSTEM_ACTOR, courierHttpError, loadShipment, oid, toActorDoc, type Oid } from "./common";
import { ACTIVE_STATUSES, PRE_PICKUP_SHIPMENT_STATUSES, toShipmentDTO, type ShipmentDTO } from "./dto";
import { markCancelled } from "./booking";
import { recordCodExpected, recordReturnCharge, recordWeightAdjustment } from "./ledger";
import { getRateCard } from "./rate-cards";
import { getShippingMarkupPercent, priceWithCard } from "./rates";

export type EventSource = "webhook" | "sync" | "mock" | "seller";

const eventKey = (e: { status: string; rawStatus: string; at: Date | string }) => `${e.status}|${e.rawStatus}|${new Date(e.at).getTime()}`;

export interface ApplyResult {
  applied: number;
  status: ShipmentStatus;
  orderStatus: OrderStatus | null;
}

/**
 * Moves the order along, step by step, when the machine allows it (system actor). Only forward:
 * when the order is already on the path, the steps before it are skipped — otherwise a
 * "returning" update for a return_initiated order would bounce it through shipped (the
 * re-attempt edge) and back.
 */
async function moveOrder(sellerId: Oid, orderId: string, path: OrderStatus[], note: string, session: ClientSession, now: Date): Promise<OrderStatus | null> {
  let order = await Order.findById(orderId, { status: 1 }, { session }).lean<Pick<IOrder, "status">>();
  if (!order) return null;
  const at = path.indexOf(order.status);
  for (const to of at >= 0 ? path.slice(at + 1) : path) {
    if (order.status === to) continue;
    if (!canTransition(order.status, to)) continue;
    await transitionOrder(sellerId, orderId, to, SYSTEM_ACTOR, { session, note, now });
    order = { status: to };
  }
  return order.status;
}

/** A delivered order's returns belong to the returns flow (3C), not the courier's RTO. */
async function orderDelivered(orderId: string, session: ClientSession): Promise<boolean> {
  return (await Order.findById(orderId, { status: 1 }, { session }).lean<Pick<IOrder, "status">>())?.status === "delivered";
}

async function notifyFailedDelivery(s: IShipment, event: CourierEvent | ITrackingEvent, session: ClientSession, rfrCount: number) {
  const orderId = s.orderId.toString();
  const number = s.orderNumber ?? "Your order";
  await Notification.updateOne(
    { sellerId: s.sellerId, dedupeKey: `shipment:${s._id.toString()}:failed-delivery:${rfrCount}` },
    {
      $setOnInsert: {
        sellerId: s.sellerId,
        type: "courier_return",
        severity: "warning",
        title: `Order ${number} failed delivery. Re-attempt or accept return?`,
        body: [`${s.courier ? courierName(s.courier) : "Courier"}: ${event.rawStatus}`, event.description].filter(Boolean).join(" — "),
        link: `/dashboard/orders/${orderId}`,
        data: { orderId, shipmentId: s._id.toString(), orderNumber: s.orderNumber, trackingNumber: s.trackingNumber, actions: ["reattempt", "accept_return"] },
        dedupeKey: `shipment:${s._id.toString()}:failed-delivery:${rfrCount}`,
      },
    },
    { upsert: true, session }
  );
}

async function notifyLost(s: IShipment, session: ClientSession) {
  await Notification.updateOne(
    { sellerId: s.sellerId, dedupeKey: `shipment:${s._id.toString()}:lost` },
    {
      $setOnInsert: {
        sellerId: s.sellerId,
        type: "order_status",
        severity: "error",
        title: `Order ${s.orderNumber ?? ""} was reported lost by the courier`.replace("  ", " "),
        body: "Open a claim with the courier from the order page.",
        link: `/dashboard/orders/${s.orderId.toString()}`,
        data: { orderId: s.orderId.toString(), shipmentId: s._id.toString() },
        dedupeKey: `shipment:${s._id.toString()}:lost`,
      },
    },
    { upsert: true, session }
  );
}

/** Weight the courier billed → extra charge at the same route/markup. */
async function weightAdjustmentFor(s: IShipment, billedWeightGrams: number): Promise<number> {
  if (!s.courier || billedWeightGrams <= (s.chargeableWeightGrams || s.declaredWeightGrams)) return 0;
  const card = await getRateCard(s.courier);
  if (!card) return 0;
  const zone = s.zone ?? "cross_zone";
  const destination = await resolveCity(s.destination.city);
  const markupPercent = await getShippingMarkupPercent(s.sellerId);
  const priced = priceWithCard(card, { zone, isRemote: Boolean(destination?.isRemote), weightGrams: billedWeightGrams, dimensionsCm: null, codAmount: s.codAmount, fragile: s.fragile, markupPercent });
  return priced ? Math.max(0, priced.total - s.shippingCharge) : 0;
}

/**
 * Appends new courier events to a shipment (duplicates ignored) and applies their effects in one
 * transaction. The shipment's status follows the newest event; late, older events are stored
 * without moving the status back.
 */
export async function applyTrackingEvents(shipmentId: Oid, events: CourierEvent[], source: EventSource, options: { now?: Date } = {}): Promise<ApplyResult> {
  await connectDB();
  const now = options.now ?? new Date();
  const preBilled = events.reduce((m, e) => Math.max(m, e.billedWeightGrams ?? 0), 0);
  const probe = await Shipment.findById(oid(shipmentId)).lean<IShipment>();
  if (!probe) throw new HttpError(404, "Shipment not found", { code: "NOT_FOUND" });
  const adjustment = preBilled > 0 && !probe.billedWeightGrams ? await weightAdjustmentFor(probe, preBilled) : 0;

  return runInTransaction(async (session) => {
    const s = await Shipment.findById(oid(shipmentId), null, { session }).lean<IShipment>();
    if (!s) throw new HttpError(404, "Shipment not found", { code: "NOT_FOUND" });
    const sellerId = s.sellerId;
    const seen = new Set((s.trackingEvents ?? []).map(eventKey));
    const fresh = events
      .filter((e) => e.status && e.rawStatus)
      .map((e) => ({ ...e, at: new Date(e.at) }))
      .filter((e) => {
        const k = eventKey(e);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .sort((a, b) => a.at.getTime() - b.at.getTime());

    const billed = fresh.reduce((m, e) => Math.max(m, e.billedWeightGrams ?? 0), 0);
    if (!fresh.length && !(billed > 0 && !s.billedWeightGrams)) {
      await Shipment.updateOne({ _id: s._id }, { $set: { lastSyncedAt: now } }, { session });
      return { applied: 0, status: s.status, orderStatus: null };
    }

    const latestExisting = Math.max(0, ...(s.trackingEvents ?? []).map((e) => new Date(e.at).getTime()));
    const set: Record<string, unknown> = { lastSyncedAt: now };
    let status = s.status;
    let orderStatus: OrderStatus | null = null;
    let attempts = s.attempts ?? 0;
    let rfrCount = (s.trackingEvents ?? []).filter((e) => e.status === "ready_for_return").length;
    const working: IShipment = { ...s };
    const orderId = s.orderId.toString();
    const label = s.courier ? courierName(s.courier) : "Courier";

    for (const e of fresh) {
      const isNewest = e.at.getTime() >= latestExisting;
      const note = `${label}: ${e.rawStatus}`;
      switch (e.status) {
        case "picked_up":
        case "in_transit":
        case "out_for_delivery": {
          if (!working.pickedUpAt) set.pickedUpAt = working.pickedUpAt = e.at;
          // A re-attempt after a refusal brings the order back from return_initiated to shipped.
          const reattempting = Boolean(working.reattempt?.requestedAt) && !working.returnAcceptedAt && e.at >= new Date(working.reattempt!.requestedAt!);
          const order = await Order.findById(orderId, { status: 1 }, { session }).lean<Pick<IOrder, "status">>();
          if (order && (order.status !== "return_initiated" || reattempting)) orderStatus = await moveOrder(sellerId, orderId, ["processing", "shipped"], note, session, now);
          if (reattempting && e.status === "out_for_delivery") set["reattempt.requestedAt"] = null;
          break;
        }
        case "delivered": {
          if (!working.pickedUpAt) set.pickedUpAt = working.pickedUpAt = e.at;
          orderStatus = await moveOrder(sellerId, orderId, ["processing", "shipped", "delivered"], note, session, now);
          set.deliveredAt = e.at;
          const card = s.courier ? await getRateCard(s.courier) : null;
          const due = await recordCodExpected(working, e.at, card?.payoutCycleDays ?? 10, session);
          if (due) {
            set["codRemittance.status"] = "pending";
            set["codRemittance.expectedAt"] = due;
          }
          break;
        }
        case "failed_attempt":
          attempts += 1;
          break;
        case "ready_for_return":
        case "returning": {
          if (e.status === "ready_for_return") {
            rfrCount += 1;
            attempts += 1;
          }
          if (!(await orderDelivered(orderId, session))) orderStatus = await moveOrder(sellerId, orderId, ["processing", "shipped", "return_initiated"], note, session, now);
          if (e.status === "ready_for_return" && !working.returnAcceptedAt) {
            set["reattempt.requestedAt"] = null;
            await notifyFailedDelivery(working, e, session, rfrCount);
          }
          break;
        }
        case "returned": {
          if (!(await orderDelivered(orderId, session))) orderStatus = await moveOrder(sellerId, orderId, ["processing", "shipped", "return_initiated", "returned"], note, session, now);
          set.returnedAt = e.at;
          set["codRemittance.status"] = "not_applicable";
          const card = s.courier ? await getRateCard(s.courier) : null;
          set.returnCharge = await recordReturnCharge(working, card?.returnChargePercent ?? 50, session, e.at);
          break;
        }
        case "lost":
          await notifyLost(working, session);
          break;
        case "cancelled":
          if (PRE_PICKUP_SHIPMENT_STATUSES.includes(status)) {
            set.cancelledAt = e.at;
            set.isActive = false;
          }
          break;
        default:
          break;
      }
      if (isNewest) status = e.status;
    }

    if (billed > 0 && !s.billedWeightGrams) {
      set.billedWeightGrams = billed;
      if (adjustment > 0) {
        set.weightAdjustment = adjustment;
        await recordWeightAdjustment(working, adjustment, billed, session, now);
      }
    }

    const last = fresh[fresh.length - 1];
    if (last && status !== s.status) {
      set.status = status;
      set.courierStatus = last.rawStatus;
      set.courierStatusCode = last.code ?? null;
    }
    if (orderStatus) set.mappedOrderStatus = orderStatus;
    set.attempts = attempts;

    await Shipment.updateOne(
      { _id: s._id },
      {
        $set: set,
        ...(fresh.length
          ? { $push: { trackingEvents: { $each: fresh.map((e) => ({ at: e.at, status: e.status, rawStatus: e.rawStatus, code: e.code ?? null, location: e.location ?? undefined, description: e.description ?? undefined, source })) } } }
          : {}),
      },
      { session }
    );
    if (set.isActive === false) {
      await Order.updateOne({ _id: s.orderId, shipmentId: s._id }, { $set: { shipmentId: null, courier: null, trackingNumber: null } }, { session });
    }
    return { applied: fresh.length, status, orderStatus };
  });
}

/** Webhook: events for this courier, matched to shipments by tracking number. */
export async function handleCourierEvents(courier: Courier, events: CourierEvent[], source: EventSource = "webhook") {
  await connectDB();
  let applied = 0;
  let unknown = 0;
  const byTracking = new Map<string, CourierEvent[]>();
  for (const e of events) byTracking.set(e.trackingNumber, [...(byTracking.get(e.trackingNumber) ?? []), e]);
  for (const [trackingNumber, list] of byTracking) {
    const shipment = await Shipment.findOne({ courier, trackingNumber }, { _id: 1 }).lean();
    if (!shipment) {
      unknown += list.length;
      continue;
    }
    applied += (await applyTrackingEvents(shipment._id, list, source)).applied;
  }
  return { received: events.length, applied, unknown };
}

// ---------------------------------------------------------------------------
// Seller actions on failed delivery
// ---------------------------------------------------------------------------

/**
 * "Re-attempt": asks the courier to try again (Leopards via its API; others → marked requested
 * with instructions to contact the courier). The order goes back to shipped when the courier
 * reports it out for delivery again.
 */
export async function requestReattempt(sellerId: Oid, shipmentId: string, actor: Actor, options: { note?: string; now?: Date } = {}): Promise<ShipmentDTO & { instructions: string | null }> {
  await connectDB();
  const s = await loadShipment(sellerId, shipmentId);
  if (!(s.status === "ready_for_return" || s.status === "failed_attempt") || s.returnAcceptedAt) {
    throw new HttpError(409, "A re-attempt is only possible after a failed delivery, before the return is accepted", { code: SHIPPING_ERROR_CODES.INVALID_ACTION });
  }
  const card = s.courier ? await getRateCard(s.courier) : null;
  const adapter = getCourierAdapter(s.courier!, s.provider);
  let method: "api" | "manual" = "manual";
  let instructions: string | null = null;
  if (adapter.provider === "mock" || card?.supportsReattempt) {
    const res = await adapter.requestReattempt(s.trackingNumber!, options.note).catch(courierHttpError);
    method = res.method;
    instructions = res.instructions;
  } else {
    const res = await adapter.requestReattempt(s.trackingNumber!, options.note).catch(() => null);
    method = res?.method ?? "manual";
    instructions = res?.instructions ?? `Call ${s.courier ? courierName(s.courier) : "the courier"} support (or your account manager) with tracking number ${s.trackingNumber} and ask them to deliver again.`;
  }
  const now = options.now ?? new Date();
  const updated = await Shipment.findOneAndUpdate(
    { _id: s._id },
    {
      $set: { reattempt: { requestedAt: now, method, note: options.note ?? null } },
      $push: { auditLog: auditEntry(toActorDoc(actor), "shipment.reattempt_requested", undefined, method === "api" ? "Sent to courier" : "Seller to contact courier") },
    },
    { returnDocument: "after" }
  ).lean<IShipment>();
  await Notification.updateMany({ sellerId: s.sellerId, "data.shipmentId": s._id.toString(), type: "courier_return", readAt: null }, { $set: { readAt: now } });
  return { ...toShipmentDTO(updated!), instructions };
}

/** "Accept return": the order becomes returned (and restocked) when the courier confirms the return. */
export async function acceptReturn(sellerId: Oid, shipmentId: string, actor: Actor, options: { now?: Date } = {}): Promise<ShipmentDTO> {
  await connectDB();
  const s = await loadShipment(sellerId, shipmentId);
  if (!["ready_for_return", "failed_attempt", "returning"].includes(s.status)) {
    throw new HttpError(409, "You can accept a return only after a failed delivery", { code: SHIPPING_ERROR_CODES.INVALID_ACTION });
  }
  const now = options.now ?? new Date();
  return runInTransaction(async (session) => {
    await moveOrder(s.sellerId, s.orderId.toString(), ["return_initiated"], "Seller accepted the return", session, now);
    const updated = await Shipment.findOneAndUpdate(
      { _id: s._id },
      { $set: { returnAcceptedAt: s.returnAcceptedAt ?? now, "reattempt.requestedAt": null }, $push: { auditLog: auditEntry(toActorDoc(actor), "shipment.return_accepted") } },
      { returnDocument: "after", session }
    ).lean<IShipment>();
    await Notification.updateMany({ sellerId: s.sellerId, "data.shipmentId": s._id.toString(), type: "courier_return", readAt: null }, { $set: { readAt: now } }, { session });
    return toShipmentDTO(updated!);
  });
}

// ---------------------------------------------------------------------------
// Dev-only mock courier progress
// ---------------------------------------------------------------------------

export function mockActionsEnabled(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.ENABLE_MOCK_COURIER_ACTIONS === "1";
}

/** Next status the test courier would report (re-attempt → out for delivery, accepted return → returning). */
export function nextSimulatedStatus(s: Pick<IShipment, "status" | "reattempt" | "returnAcceptedAt">): ShipmentStatus | null {
  if (s.status === "ready_for_return" || s.status === "failed_attempt") {
    if (s.returnAcceptedAt) return "returning";
    if (s.reattempt?.requestedAt) return "out_for_delivery";
    return s.status === "failed_attempt" ? "out_for_delivery" : null;
  }
  return nextMockStatus(s.status);
}

/** Moves a test-courier shipment to the next (or given) status, as if the courier reported it. */
export async function advanceMockShipment(sellerId: Oid, shipmentId: string, options: { to?: ShipmentStatus; billedWeightGrams?: number; now?: Date } = {}): Promise<ShipmentDTO> {
  if (!mockActionsEnabled()) throw new HttpError(404, "Not found", { code: "NOT_FOUND" });
  await connectDB();
  const s = await loadShipment(sellerId, shipmentId);
  if (s.provider !== "mock") throw new HttpError(409, "Only test-courier parcels can be moved by hand", { code: SHIPPING_ERROR_CODES.INVALID_ACTION });
  if (!s.trackingNumber || s.isActive === false || !ACTIVE_STATUSES.includes(s.status)) throw new HttpError(409, "This parcel's journey is finished", { code: SHIPPING_ERROR_CODES.INVALID_ACTION });
  const to = options.to ?? nextSimulatedStatus(s);
  if (!to) throw new HttpError(409, "Choose re-attempt or accept return first", { code: SHIPPING_ERROR_CODES.INVALID_ACTION });
  const last = Math.max(0, ...(s.trackingEvents ?? []).map((e) => new Date(e.at).getTime()));
  // Strictly after the last event, but never in the future (reports count up to "now").
  const at = new Date(Math.max((options.now ?? new Date()).getTime(), last + 1));
  const event: CourierEvent = {
    trackingNumber: s.trackingNumber,
    status: to,
    rawStatus: MOCK_RAW_STATUS[to],
    at,
    location: null,
    description: to === "ready_for_return" ? "Customer refused the parcel" : null,
    billedWeightGrams: options.billedWeightGrams ?? null,
  };
  await applyTrackingEvents(s._id, [event], "mock", { now: at });
  return toShipmentDTO((await Shipment.findById(s._id).lean<IShipment>())!);
}

// ---------------------------------------------------------------------------
// Cron sync
// ---------------------------------------------------------------------------

export interface SyncResult {
  checked: number;
  updated: number;
  failed: number;
  autoCancelled: number;
}

/**
 * Polls active shipments not synced in the last `staleMinutes` (oldest first, `limit` per run).
 * Bookings whose order was cancelled before pickup are cancelled with the courier.
 */
export async function syncShipments(options: { limit?: number; staleMinutes?: number; now?: Date } = {}): Promise<SyncResult> {
  await connectDB();
  const now = options.now ?? new Date();
  const stale = new Date(now.getTime() - (options.staleMinutes ?? 20) * 60_000);
  const result: SyncResult = { checked: 0, updated: 0, failed: 0, autoCancelled: 0 };

  // Orders cancelled before pickup keep no live courier booking.
  const preParcels = await Shipment.find({ isActive: true, status: { $in: PRE_PICKUP_SHIPMENT_STATUSES } }, { orderId: 1 }).limit(500).lean<IShipment[]>();
  if (preParcels.length) {
    const cancelledOrders = await Order.find({ _id: { $in: preParcels.map((s) => s.orderId) }, status: "cancelled" }, { _id: 1 }).lean();
    const ids = new Set(cancelledOrders.map((o) => o._id.toString()));
    for (const p of preParcels.filter((x) => ids.has(x.orderId.toString()))) {
      const s = (await Shipment.findById(p._id).lean<IShipment>())!;
      try {
        if (s.trackingNumber) await getCourierAdapter(s.courier!, s.provider).cancel(s.trackingNumber);
        await runInTransaction((session) => markCancelled(s.sellerId, s, SYSTEM_ACTOR, { reason: "Order was cancelled", now, source: "sync" }, session));
        result.autoCancelled += 1;
      } catch (error) {
        console.error("[shipping-sync] auto-cancel failed", s._id.toString(), error);
        result.failed += 1;
      }
    }
  }

  const due = await Shipment.find({
    isActive: true,
    trackingNumber: { $type: "string" },
    status: { $in: ACTIVE_STATUSES },
    $or: [{ lastSyncedAt: null }, { lastSyncedAt: { $lt: stale } }],
  })
    .sort({ lastSyncedAt: 1, _id: 1 })
    .limit(options.limit ?? 100)
    .lean<IShipment[]>();

  for (const s of due) {
    result.checked += 1;
    const adapter = getCourierAdapter(s.courier!, s.provider);
    try {
      if (!adapter.configured) {
        await Shipment.updateOne({ _id: s._id }, { $set: { lastSyncedAt: now } });
        continue;
      }
      const events = await adapter.track(s.trackingNumber!, { bookedAt: s.bookedAt, pickupRequestedAt: s.pickupRequestedAt, now });
      const res = await applyTrackingEvents(s._id, events, "sync", { now });
      if (res.applied) result.updated += 1;
    } catch (error) {
      result.failed += 1;
      await Shipment.updateOne({ _id: s._id }, { $set: { lastSyncedAt: now } });
      console.error("[shipping-sync] track failed", s._id.toString(), error instanceof Error ? error.message : error);
    }
  }
  return result;
}

