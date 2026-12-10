/**
 * Booking flow: defaults from the order → quote → courier booking → Shipment + order fields +
 * shipping_charge ledger entry (order moves confirmed → processing). Plus cancel (only before
 * pickup), parcel edits (only before pickup) and pickup requests.
 */
import type { ClientSession } from "mongoose";

import { courierName, type Courier } from "@/constants/couriers";
import { isBeforePickup } from "@/constants/orders";
import { HttpError, badRequest, notFound, toObjectId } from "@/lib/api";
import { auditEntry, type Actor } from "@/lib/audit";
import { getCourierAdapter, localPhone, type BookingRequest, type CourierAdapter } from "@/lib/couriers";
import { connectDB } from "@/lib/db";
import { Notification } from "@/models/Notification";
import { Order, type IOrder } from "@/models/Order";
import { Shipment, type IShipment } from "@/models/Shipment";
import { runInTransaction } from "@/services/inventory";
import { transitionOrder } from "@/services/orders";
import { itemLabel } from "@/services/orders/format";
import { bookShipmentSchema, editShipmentSchema, pickupRequestSchema, type BookShipmentInput, type EditShipmentInput } from "@/validators/shipping";

import { resolveCity } from "./cities";
import { RTO_WARNING_MESSAGE, SHIPMENT_LOCKED_MESSAGE, SHIPPING_ERROR_CODES, courierHttpError, loadShipment, oid, toActorDoc, type Oid } from "./common";
import { PRE_PICKUP_SHIPMENT_STATUSES, toShipmentDTO, type ShipmentDTO } from "./dto";
import { cancelShippingCharge, recordShippingCharge, updateShippingCharge } from "./ledger";
import { quoteRates, toSellerQuotes, type DimensionsCm, type InternalQuote, type QuoteResult, type SellerQuoteResultDTO } from "./rates";
import { getShippingSettings, type PickupAddressDTO, type ShippingSettingsDTO } from "./settings";

const BOOKABLE_ORDER_STATUSES = ["confirmed", "processing"] as const;

async function loadOrder(sellerId: Oid, orderId: string, session?: ClientSession): Promise<IOrder> {
  const order = await Order.findOne({ _id: toObjectId(orderId, "Order"), sellerId: oid(sellerId) }, null, { session }).lean<IOrder>();
  if (!order) throw notFound("Order not found");
  return order;
}

/**
 * Sum of item weights × quantity (default weight for items without one). `quantity` is what is
 * still on the order — a partial cancellation already lowered it (and counted the cut in
 * `cancelledQuantity`), so the cut must not be subtracted again.
 */
export function orderWeightGrams(order: Pick<IOrder, "items">, defaultWeightGrams = 500): number {
  const total = (order.items ?? []).reduce((sum, i) => sum + (i.weightGrams && i.weightGrams > 0 ? i.weightGrams : defaultWeightGrams) * Math.max(0, i.quantity), 0);
  return Math.max(1, Math.round(total));
}

/** Cash the rider collects: the unpaid part of a COD order, else 0. */
export function orderCodAmount(order: Pick<IOrder, "paymentMethod" | "paymentStatus" | "total" | "amountPaid">): number {
  if (order.paymentMethod !== "cod" || order.paymentStatus === "paid") return 0;
  return Math.max(0, Math.round((order.total ?? 0) - (order.amountPaid ?? 0)));
}

function contentsOf(order: Pick<IOrder, "items">): string {
  return (order.items ?? [])
    .filter((i) => i.quantity > 0)
    .map((i) => `${i.quantity}× ${itemLabel(i)}`)
    .join(", ")
    .slice(0, 200);
}

/** Picks the courier by the seller's rule: cheapest COD (default), cheapest, or a preferred one (falls back to cheapest COD). */
export function pickCourier(result: QuoteResult, settings: Pick<ShippingSettingsDTO, "defaultCourierRule" | "preferredCourier">, codAmount: number): Courier | null {
  const fallback = codAmount > 0 ? result.cheapestCod : result.cheapest;
  if (settings.defaultCourierRule === "preferred" && settings.preferredCourier) {
    const q = result.quotes.find((x) => x.courier === settings.preferredCourier && x.available && (codAmount === 0 || x.supportsCod));
    if (q) return q.courier;
  }
  if (settings.defaultCourierRule === "cheapest") return result.cheapest && (codAmount === 0 || result.quotes.find((q) => q.courier === result.cheapest)?.supportsCod) ? result.cheapest : fallback;
  return result.cheapestCod ?? fallback;
}

export interface BookingDefaults {
  weightGrams: number;
  codAmount: number;
  pieces: number;
  fragile: boolean;
  contents: string;
  destinationCity: string;
}

export interface BookingContextDTO {
  canBook: boolean;
  /** Why booking isn't possible (order status, already booked, no courier). */
  reason: string | null;
  defaults: BookingDefaults;
  /** Courier the seller's rule picks. */
  recommended: Courier | null;
  quotes: SellerQuoteResultDTO;
  pickupAddress: PickupAddressDTO | null;
}

function bookingBlocker(order: IOrder): string | null {
  if (!(BOOKABLE_ORDER_STATUSES as readonly string[]).includes(order.status)) {
    if (order.status === "pending") return "Confirm the order before booking a courier";
    return "This order can't be booked any more";
  }
  if (order.shipmentId) return "A courier is already booked for this order";
  return null;
}

/** Defaults, quotes and the recommended courier for the booking sheet. */
export async function getBookingContext(sellerId: Oid, orderId: string, overrides: Partial<Omit<BookingDefaults, "destinationCity" | "contents">> & { dimensionsCm?: DimensionsCm | null } = {}): Promise<BookingContextDTO> {
  await connectDB();
  const [order, settings] = await Promise.all([loadOrder(sellerId, orderId), getShippingSettings(sellerId)]);
  const defaults: BookingDefaults = {
    weightGrams: overrides.weightGrams ?? orderWeightGrams(order, settings.defaultWeightGrams),
    codAmount: overrides.codAmount ?? orderCodAmount(order),
    pieces: overrides.pieces ?? 1,
    fragile: overrides.fragile ?? settings.fragileDefault,
    contents: contentsOf(order),
    destinationCity: order.shippingAddress?.city ?? "",
  };
  const result = await quoteRates({ sellerId, destinationCity: defaults.destinationCity, weightGrams: defaults.weightGrams, dimensionsCm: overrides.dimensionsCm, codAmount: defaults.codAmount, fragile: defaults.fragile });
  const recommended = pickCourier(result, settings, defaults.codAmount);
  let reason = bookingBlocker(order);
  if (!reason && !settings.pickupAddress) reason = "Add your pickup address in shipping settings first";
  if (!reason && !recommended) reason = result.quotes.find((q) => q.reason)?.reason ?? "No courier delivers to this city — deliver it yourself";
  return { canBook: !reason, reason, defaults, recommended, quotes: toSellerQuotes(result), pickupAddress: settings.pickupAddress };
}

function bookingRequest(order: IOrder, pickup: PickupAddressDTO, quote: InternalQuote, opts: { weightGrams: number; dimensionsCm?: DimensionsCm | null; pieces: number; codAmount: number; fragile: boolean; contents: string }, destination: IShipment["destination"]): BookingRequest {
  return {
    courier: quote.courier,
    reference: order.orderNumber,
    shipper: { name: pickup.name, phone: localPhone(pickup.phone), address: [pickup.line1, pickup.area].filter(Boolean).join(", "), city: pickup.city },
    consignee: {
      name: destination.name || order.customerSnapshot.name,
      phone: localPhone(destination.phone || order.customerSnapshot.phone),
      address: [destination.line1, destination.line2, destination.area, destination.landmark ? `Near ${destination.landmark}` : null].filter(Boolean).join(", "),
      city: destination.city,
      email: order.customerSnapshot.email ?? null,
    },
    weightGrams: opts.weightGrams,
    dimensionsCm: opts.dimensionsCm ?? null,
    pieces: opts.pieces,
    codAmount: opts.codAmount,
    fragile: opts.fragile,
    contents: opts.contents || "Parcel",
  };
}

function pricedFields(quote: InternalQuote) {
  return {
    zone: quote.zone,
    chargeableWeightGrams: quote.chargeableWeightGrams,
    volumetricWeightGrams: quote.volumetricWeightGrams,
    isEstimatedRate: quote.isEstimated,
    shippingCharge: quote.total,
    courierCost: quote.courierCost,
    fees: { ...quote.breakdown },
  };
}

export interface BookOptions {
  now?: Date;
}

/**
 * Books a courier for an order (status confirmed/processing, no live shipment). Defaults: the
 * seller's courier rule (cheapest COD), weight from products × qty, COD = unpaid total of a COD
 * order, fragile from settings. Creates the Shipment, sets courier/tracking on the order, moves it
 * to processing and records the shipping charge. Courier failures → 502 COURIER_ERROR.
 */
export async function bookShipment(sellerId: Oid, input: BookShipmentInput, actor: Actor, options: BookOptions = {}): Promise<ShipmentDTO> {
  const data = bookShipmentSchema.parse(input);
  await connectDB();
  const now = options.now ?? new Date();
  const [order, settings] = await Promise.all([loadOrder(sellerId, data.orderId), getShippingSettings(sellerId)]);
  const blocker = bookingBlocker(order);
  if (blocker) throw new HttpError(409, blocker, { code: order.shipmentId ? SHIPPING_ERROR_CODES.ALREADY_BOOKED : SHIPPING_ERROR_CODES.NOT_BOOKABLE });
  const pickup = settings.pickupAddress;
  if (!pickup) throw new HttpError(409, "Add your pickup address in shipping settings first", { code: SHIPPING_ERROR_CODES.NOT_BOOKABLE });

  const opts = {
    weightGrams: data.weightGrams ?? orderWeightGrams(order, settings.defaultWeightGrams),
    dimensionsCm: data.dimensionsCm ?? null,
    pieces: data.pieces ?? 1,
    codAmount: data.codAmount ?? orderCodAmount(order),
    fragile: data.fragile ?? settings.fragileDefault,
    contents: data.contents ?? contentsOf(order),
  };
  const result = await quoteRates({ sellerId, destinationCity: order.shippingAddress.city, weightGrams: opts.weightGrams, dimensionsCm: opts.dimensionsCm, codAmount: opts.codAmount, fragile: opts.fragile });
  const courier = data.courier ?? pickCourier(result, settings, opts.codAmount);
  const quote = result.quotes.find((q) => q.courier === courier);
  if (!courier || !quote?.available) {
    const reason = quote?.reason ?? result.quotes.find((q) => q.reason)?.reason ?? "No courier delivers to this city — deliver it yourself";
    throw new HttpError(422, reason, { code: SHIPPING_ERROR_CODES.COURIER_UNAVAILABLE, errors: { courier: [reason] } });
  }

  const adapter = getCourierAdapter(courier);
  const destination = { ...order.shippingAddress, name: order.shippingAddress.name || order.customerSnapshot.name, phone: order.shippingAddress.phone || order.customerSnapshot.phone || undefined };
  const destCity = await resolveCity(destination.city);
  if (destCity) destination.city = destCity.name; // "Pindi" → "Rawalpindi" for the courier and the label

  // Claim the order first (unique active shipment per order), then call the courier.
  let draft: IShipment;
  try {
    draft = (
      await Shipment.create({
        sellerId: oid(sellerId),
        orderId: order._id,
        orderNumber: order.orderNumber,
        isActive: true,
        mode: "courier",
        courier,
        provider: adapter.provider,
        status: "booked",
        destination: { ...destination, cityId: destCity ? oid(destCity.id) : null },
        codAmount: opts.codAmount,
        declaredWeightGrams: opts.weightGrams,
        dimensions: opts.dimensionsCm ?? {},
        pieces: opts.pieces,
        fragile: opts.fragile,
        contents: opts.contents || null,
        ...pricedFields(quote),
        pickup: { address: { name: pickup.name, phone: pickup.phone ?? undefined, line1: pickup.line1, area: pickup.area ?? undefined, city: pickup.city } },
        codRemittance: { status: opts.codAmount > 0 ? "pending" : "not_applicable" },
      })
    ).toObject();
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new HttpError(409, "A courier is already booked for this order", { code: SHIPPING_ERROR_CODES.ALREADY_BOOKED });
    throw error;
  }

  let booking;
  try {
    booking = await adapter.book(bookingRequest(order, pickup, quote, opts, destination));
  } catch (error) {
    await Shipment.deleteOne({ _id: draft._id });
    courierHttpError(error);
  }

  try {
    return await runInTransaction(async (session) => {
      const by = toActorDoc(actor);
      const updated = await Shipment.findOneAndUpdate(
        { _id: draft._id },
        {
          $set: { trackingNumber: booking.trackingNumber, providerRef: booking.providerRef ?? null, labelUrl: booking.labelUrl ?? null, bookedAt: now, courierStatus: "Booked" },
          $push: {
            trackingEvents: { at: now, status: "booked", rawStatus: "Booked", source: "booking", description: `Booked with ${courierName(courier)}` },
            auditLog: auditEntry(by, "shipment.booked", undefined, `${courierName(courier)} ${booking.trackingNumber}`),
          },
        },
        { session, returnDocument: "after" }
      ).lean<IShipment>();
      if (order.status === "confirmed") await transitionOrder(sellerId, order._id.toString(), "processing", actor, { session, note: `Courier booked: ${courierName(courier)}`, now });
      const res = await Order.updateOne(
        { _id: order._id, sellerId: oid(sellerId), shipmentId: null },
        {
          $set: { shipmentId: draft._id, courier, trackingNumber: booking.trackingNumber },
          $push: { auditLog: auditEntry(by, "order.shipment_booked", { courier: { to: courier }, trackingNumber: { to: booking.trackingNumber } }, `Booked with ${courierName(courier)}`) },
        },
        { session }
      );
      if (!res.matchedCount) throw new HttpError(409, "A courier is already booked for this order", { code: SHIPPING_ERROR_CODES.ALREADY_BOOKED });
      await recordShippingCharge(updated!, session, by, now);
      return toShipmentDTO(updated!);
    });
  } catch (error) {
    // Keep the courier side consistent: undo the booking we just made.
    await adapter.cancel(booking.trackingNumber).catch(() => undefined);
    await Shipment.deleteOne({ _id: draft._id });
    throw error;
  }
}

export interface BulkBookResult {
  orderId: string;
  orderNumber: string | null;
  ok: boolean;
  shipment?: ShipmentDTO;
  error?: string;
}

/** Books each order with its defaults (the seller's courier rule). One failure doesn't stop the rest. */
export async function bulkBookShipments(sellerId: Oid, orderIds: string[], actor: Actor): Promise<{ booked: number; failed: number; results: BulkBookResult[] }> {
  const results: BulkBookResult[] = [];
  for (const orderId of [...new Set(orderIds)]) {
    try {
      const shipment = await bookShipment(sellerId, { orderId }, actor);
      results.push({ orderId, orderNumber: shipment.orderNumber, ok: true, shipment });
    } catch (error) {
      const order = await Order.findOne({ _id: orderId, sellerId: oid(sellerId) }, { orderNumber: 1 }).lean();
      results.push({ orderId, orderNumber: order?.orderNumber ?? null, ok: false, error: error instanceof Error ? error.message : "Couldn't book" });
    }
  }
  return { booked: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results };
}

function assertBeforePickup(shipment: IShipment, order: IOrder | null, message: string, code: string) {
  const pre = shipment.isActive !== false && PRE_PICKUP_SHIPMENT_STATUSES.includes(shipment.status) && !shipment.pickedUpAt;
  if (!pre || (order && !isBeforePickup(order))) throw new HttpError(409, message, { code });
}

/**
 * Cancels the courier booking — only before pickup (free with every courier). After pickup →
 * 409 RTO_WARNING. The order keeps its status (book again or cancel the order).
 */
export async function cancelShipment(sellerId: Oid, shipmentId: string, actor: Actor, options: { reason?: string; now?: Date } = {}): Promise<ShipmentDTO> {
  await connectDB();
  const shipment = await loadShipment(sellerId, shipmentId);
  if (shipment.status === "cancelled") throw new HttpError(409, "This booking is already cancelled", { code: SHIPPING_ERROR_CODES.INVALID_ACTION });
  const order = await Order.findOne({ _id: shipment.orderId, sellerId: oid(sellerId) }).lean<IOrder>();
  assertBeforePickup(shipment, order, RTO_WARNING_MESSAGE, SHIPPING_ERROR_CODES.RTO_WARNING);
  const now = options.now ?? new Date();

  if (shipment.trackingNumber) {
    await getCourierAdapter(shipment.courier!, shipment.provider)
      .cancel(shipment.trackingNumber)
      .catch(courierHttpError);
  }
  return runInTransaction((session) => markCancelled(sellerId, shipment, actor, { reason: options.reason, now, source: "seller" }, session));
}

/**
 * The order was cancelled before pickup: cancel its live courier booking right away (free
 * before pickup) — the courier first, then the shipment, the `shipping_charge` ledger entry and
 * the order's courier fields. If the courier can't be reached the booking stays active, the
 * tracking cron retries (see `syncShipments`) and the seller gets a notification. Never throws.
 */
export async function cancelBookingOfCancelledOrder(sellerId: Oid, orderId: string, actor: Actor, options: { now?: Date } = {}): Promise<{ cancelled: boolean; error: string | null }> {
  await connectDB();
  const shipment = await Shipment.findOne({ sellerId: oid(sellerId), orderId: oid(orderId), isActive: true, status: { $in: PRE_PICKUP_SHIPMENT_STATUSES }, pickedUpAt: null }).lean<IShipment>();
  if (!shipment) return { cancelled: false, error: null };
  const order = await Order.findOne({ _id: shipment.orderId, sellerId: oid(sellerId) }, { status: 1, orderNumber: 1 }).lean<IOrder>();
  if (order?.status !== "cancelled") return { cancelled: false, error: null };
  const now = options.now ?? new Date();
  try {
    if (shipment.trackingNumber) await getCourierAdapter(shipment.courier!, shipment.provider).cancel(shipment.trackingNumber);
    await runInTransaction((session) => markCancelled(sellerId, shipment, actor, { reason: "Order was cancelled", now, source: "seller" }, session));
    return { cancelled: true, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Courier didn't answer";
    const name = shipment.courier ? courierName(shipment.courier) : "the courier";
    await Notification.updateOne(
      { sellerId: oid(sellerId), dedupeKey: `shipment:${shipment._id.toString()}:cancel-failed` },
      {
        $setOnInsert: {
          sellerId: oid(sellerId),
          type: "order_status",
          severity: "warning",
          title: `Couldn't cancel the ${name} booking for ${order.orderNumber}`,
          body: `We'll keep trying. Don't hand the parcel to the rider. If it's urgent, call ${name} with tracking number ${shipment.trackingNumber ?? ""}.`.replace(" .", "."),
          link: `/dashboard/orders/${orderId}`,
          data: { orderId, shipmentId: shipment._id.toString(), error: message },
          dedupeKey: `shipment:${shipment._id.toString()}:cancel-failed`,
        },
      },
      { upsert: true }
    ).catch(() => undefined);
    return { cancelled: false, error: message };
  }
}

/** Marks a shipment cancelled (no courier call): shipment, ledger, order fields. */
export async function markCancelled(sellerId: Oid, shipment: IShipment, actor: Actor, opts: { reason?: string; now: Date; source: string }, session: ClientSession): Promise<ShipmentDTO> {
  const by = toActorDoc(actor);
  const updated = await Shipment.findOneAndUpdate(
    { _id: shipment._id, sellerId: oid(sellerId), status: { $in: PRE_PICKUP_SHIPMENT_STATUSES } },
    {
      $set: { status: "cancelled", cancelledAt: opts.now, isActive: false, courierStatus: "Cancelled" },
      $push: {
        trackingEvents: { at: opts.now, status: "cancelled", rawStatus: "Booking cancelled", source: opts.source, description: opts.reason ?? null },
        auditLog: auditEntry(by, "shipment.cancelled", undefined, opts.reason),
      },
    },
    { session, returnDocument: "after" }
  ).lean<IShipment>();
  if (!updated) throw new HttpError(409, "This parcel was just updated. Refresh and try again.", { code: SHIPPING_ERROR_CODES.INVALID_ACTION });
  await cancelShippingCharge(updated, session);
  await Order.updateOne(
    { _id: shipment.orderId, sellerId: oid(sellerId), shipmentId: shipment._id },
    {
      $set: { shipmentId: null, courier: null, trackingNumber: null },
      $push: { auditLog: auditEntry(by, "order.shipment_cancelled", { trackingNumber: { from: shipment.trackingNumber, to: null } }, opts.reason ?? "Courier booking cancelled") },
    },
    { session }
  );
  return toShipmentDTO(updated);
}

/**
 * Edits COD amount, weight/dimensions, pieces or address — only before pickup (blueprint policy
 * table), else 409 SHIPMENT_LOCKED. The price is re-quoted (ledger follows). Couriers without an
 * edit API are cancelled and re-booked (new tracking number).
 */
export async function editShipment(sellerId: Oid, shipmentId: string, input: EditShipmentInput, actor: Actor): Promise<ShipmentDTO> {
  const data = editShipmentSchema.parse(input);
  await connectDB();
  const shipment = await loadShipment(sellerId, shipmentId);
  const order = await Order.findOne({ _id: shipment.orderId, sellerId: oid(sellerId) }).lean<IOrder>();
  if (!order) throw notFound("Order not found");
  assertBeforePickup(shipment, order, SHIPMENT_LOCKED_MESSAGE, SHIPPING_ERROR_CODES.SHIPMENT_LOCKED);

  const destination = data.destination ? { ...shipment.destination, ...data.destination, area: data.destination.area ?? undefined } : shipment.destination;
  const opts = {
    weightGrams: data.weightGrams ?? shipment.declaredWeightGrams,
    dimensionsCm: data.dimensionsCm !== undefined ? data.dimensionsCm : shipment.dimensions?.lengthCm ? shipment.dimensions : null,
    pieces: data.pieces ?? shipment.pieces ?? 1,
    codAmount: data.codAmount ?? shipment.codAmount,
    fragile: shipment.fragile,
    contents: shipment.contents ?? "",
  };
  const result = await quoteRates({ sellerId, destinationCity: destination.city, weightGrams: opts.weightGrams, dimensionsCm: opts.dimensionsCm, codAmount: opts.codAmount, fragile: opts.fragile, couriers: [shipment.courier!] });
  const quote = result.quotes[0];
  if (!quote?.available) throw badRequest(quote?.reason ?? "This courier can't deliver there", { "destination.city": [quote?.reason ?? "Not served"] }, SHIPPING_ERROR_CODES.COURIER_UNAVAILABLE);

  const adapter: CourierAdapter = getCourierAdapter(shipment.courier!, shipment.provider);
  let trackingNumber = shipment.trackingNumber;
  let labelUrl = shipment.labelUrl ?? null;
  if (adapter.provider !== "mock" && shipment.trackingNumber) {
    const settings = await getShippingSettings(sellerId);
    const rebooked = await adapter.book(bookingRequest(order, settings.pickupAddress!, quote, opts, destination)).catch(courierHttpError);
    await adapter.cancel(shipment.trackingNumber).catch(() => undefined);
    trackingNumber = rebooked.trackingNumber;
    labelUrl = rebooked.labelUrl ?? null;
  }

  const changes: Record<string, { from?: unknown; to?: unknown }> = {};
  if (opts.weightGrams !== shipment.declaredWeightGrams) changes.weightGrams = { from: shipment.declaredWeightGrams, to: opts.weightGrams };
  if (opts.codAmount !== shipment.codAmount) changes.codAmount = { from: shipment.codAmount, to: opts.codAmount };
  if (opts.pieces !== shipment.pieces) changes.pieces = { from: shipment.pieces, to: opts.pieces };
  if (data.destination) changes.address = { from: `${shipment.destination.line1}, ${shipment.destination.city}`, to: `${destination.line1}, ${destination.city}` };
  if (trackingNumber !== shipment.trackingNumber) changes.trackingNumber = { from: shipment.trackingNumber, to: trackingNumber };

  return runInTransaction(async (session) => {
    const by = toActorDoc(actor);
    const updated = await Shipment.findOneAndUpdate(
      { _id: shipment._id, status: { $in: PRE_PICKUP_SHIPMENT_STATUSES } },
      {
        $set: {
          ...pricedFields(quote),
          declaredWeightGrams: opts.weightGrams,
          dimensions: opts.dimensionsCm ?? {},
          pieces: opts.pieces,
          codAmount: opts.codAmount,
          destination,
          trackingNumber,
          labelUrl,
          "codRemittance.status": opts.codAmount > 0 ? "pending" : "not_applicable",
        },
        $push: { auditLog: auditEntry(by, "shipment.updated", changes) },
      },
      { session, returnDocument: "after", runValidators: true }
    ).lean<IShipment>();
    if (!updated) throw new HttpError(409, SHIPMENT_LOCKED_MESSAGE, { code: SHIPPING_ERROR_CODES.SHIPMENT_LOCKED });
    await updateShippingCharge(updated, session);
    if (trackingNumber !== shipment.trackingNumber) await Order.updateOne({ _id: order._id }, { $set: { trackingNumber } }, { session });
    return toShipmentDTO(updated);
  });
}

/**
 * Asks the courier to collect one or many booked parcels (grouped per courier). Parcels that
 * aren't waiting for pickup are skipped and listed.
 */
export async function requestPickup(sellerId: Oid, shipmentIds: string[], actor: Actor, options: { now?: Date } = {}) {
  const data = pickupRequestSchema.parse({ shipmentIds });
  await connectDB();
  const now = options.now ?? new Date();
  const settings = await getShippingSettings(sellerId);
  if (!settings.pickupAddress) throw new HttpError(409, "Add your pickup address in shipping settings first", { code: SHIPPING_ERROR_CODES.NOT_BOOKABLE });
  const found = await Shipment.find({ _id: { $in: data.shipmentIds.map(oid) }, sellerId: oid(sellerId) }).lean<IShipment[]>();
  if (!found.length) throw notFound("Shipment not found");
  const ready = found.filter((s) => s.isActive !== false && s.status === "booked" && s.trackingNumber);
  const skipped = found.filter((s) => !ready.includes(s)).map((s) => ({ id: s._id.toString(), orderNumber: s.orderNumber ?? null, reason: s.status === "pickup_scheduled" ? "Pickup already requested" : "Not waiting for pickup" }));

  const groups = new Map<string, IShipment[]>();
  for (const s of ready) groups.set(`${s.courier}|${s.provider}`, [...(groups.get(`${s.courier}|${s.provider}`) ?? []), s]);

  const pickup = settings.pickupAddress;
  const by = toActorDoc(actor);
  const requested: ShipmentDTO[] = [];
  const failed: { id: string; orderNumber: string | null; reason: string }[] = [];
  for (const group of groups.values()) {
    const adapter = getCourierAdapter(group[0].courier!, group[0].provider);
    try {
      const res = await adapter.requestPickup({
        trackingNumbers: group.map((s) => s.trackingNumber!),
        address: { name: pickup.name, phone: localPhone(pickup.phone), address: [pickup.line1, pickup.area].filter(Boolean).join(", "), city: pickup.city },
      });
      for (const s of group) {
        const updated = await Shipment.findOneAndUpdate(
          { _id: s._id, status: "booked" },
          {
            $set: { status: "pickup_scheduled", pickupRequestedAt: now, "pickup.scheduledFor": res.scheduledFor, "pickup.reference": res.reference, courierStatus: "Pickup requested" },
            $push: {
              trackingEvents: { at: now, status: "pickup_scheduled", rawStatus: "Pickup requested", source: "seller", description: res.reference ? `Pickup reference ${res.reference}` : null },
              auditLog: auditEntry(by, "shipment.pickup_requested", undefined, res.reference ?? undefined),
            },
          },
          { returnDocument: "after" }
        ).lean<IShipment>();
        if (updated) requested.push(toShipmentDTO(updated));
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Couldn't request a pickup";
      for (const s of group) failed.push({ id: s._id.toString(), orderNumber: s.orderNumber ?? null, reason });
    }
  }
  return { requested: requested.length, shipments: requested, skipped, failed };
}
