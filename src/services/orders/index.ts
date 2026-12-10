/**
 * Order service — the one place orders are created and changed. Route handlers, the AI agent
 * (`actor: { type: "agent" }`), courier sync and cron jobs all call these functions.
 *
 * Every function is scoped to `sellerId`, runs in a transaction (or joins `options.session`),
 * returns plain DTOs (`id` strings, ISO dates, integer PKR) and throws `HttpError`s with a
 * stable `code` (see ORDER_ERROR_CODES) that the API layer turns into responses.
 */
import { Types, type ClientSession } from "mongoose";

import type { OrderChannel } from "@/constants/channels";
import {
  DEFAULT_COD_LIMIT,
  DEFAULT_CONFIRM_SLA_HOURS,
  ORDER_STATUS_LABELS,
  canTransition,
  isBeforePickup,
  isOrderStatus,
  type OrderStatus,
} from "@/constants/orders";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/constants/payments";
import { HttpError, badRequest, notFound, paginated, toObjectId, type FieldErrors } from "@/lib/api";
import { auditEntry, diffChanges, type Actor, type AuditChange } from "@/lib/audit";
import { randomToken } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { formatOrderNumber, nextOrderNumber } from "@/models/Counter";
import { Notification } from "@/models/Notification";
import { Order, type IOrder, type IOrderItem } from "@/models/Order";
import { Product, unitPriceFor, type IProduct } from "@/models/Product";
import type { IActor } from "@/models/shared";
import { User } from "@/models/User";
import type { AuditEntryDTO, OrderDTO, OrderListDTO, OrderStatusCounts, OrderNoteDTO } from "@/types/order";
import {
  cancelOrderSchema,
  createOrderSchema,
  orderListQuerySchema,
  orderNoteSchema,
  transitionOrderSchema,
  updateOrderSchema,
  type CancelOrderInput,
  type CreateOrderInput,
  type OrderListFilters,
  type UpdateOrderInput,
} from "@/validators/orders";

import { refreshCustomerStats, resolveCustomerForOrder } from "../customers";
import { OutOfStockError, isOutOfStockError, releaseStock, reserveStock, runInTransaction, stockShortfallText } from "../inventory";
import { recordCodOnDelivery } from "../payments/cod";
import { assertCodAllowedForRisk } from "../risk";

import { addressLine, displayPhone, formatRs, itemLabel } from "./format";
import { buildOrderFilter } from "./filters";
import { toActorDTO, toAuditDTO, toOrderDTO, toOrderSummary } from "./serialize";

export { toOrderDTO, toOrderSummary } from "./serialize";
export { buildOrderFilter } from "./filters";
export { OutOfStockError, isOutOfStockError } from "../inventory";
export type { Actor } from "@/lib/audit";

/** `code` values on errors thrown by this service. */
export const ORDER_ERROR_CODES = {
  CUSTOMER_BLOCKED: "CUSTOMER_BLOCKED",
  COD_LIMIT: "COD_LIMIT",
  PRODUCT_UNAVAILABLE: "PRODUCT_UNAVAILABLE",
  OUT_OF_STOCK: "OUT_OF_STOCK",
  INVALID_TRANSITION: "INVALID_TRANSITION",
  ORDER_LOCKED: "ORDER_LOCKED",
  RTO_WARNING: "RTO_WARNING",
  ORDER_CHANGED: "ORDER_CHANGED",
  COURIER_BOOKED: "COURIER_BOOKED",
} as const;

export const COURIER_BOOKED_MESSAGE = "A courier is booked for this order. Cancel the booking first (it's free before pickup), make the change, then book again.";
/** Order changes that would make the booked parcel wrong (cash to collect, weight, address). */
const PARCEL_FIELDS = ["items", "total", "paymentMethod", "address", "customer"] as const;

export const ORDER_LOCKED_MESSAGE = "Order is in transit — no changes possible";
export const RTO_WARNING_MESSAGE = "This order is with the courier. Cancelling now sends the parcel back to you, and the courier charges for the return.";

type Oid = Types.ObjectId | string;
const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);

export interface ServiceOptions {
  /** Join the caller's transaction instead of starting one. */
  session?: ClientSession | null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function toActorDoc(actor: Actor): IActor {
  const id = actor.id && Types.ObjectId.isValid(actor.id.toString()) && /^[0-9a-f]{24}$/i.test(actor.id.toString()) ? new Types.ObjectId(actor.id.toString()) : null;
  return { type: actor.type, id, ...(actor.name ? { name: actor.name } : {}) };
}

function audit(actor: Actor, action: string, changes?: Record<string, AuditChange>, note?: string) {
  return auditEntry(toActorDoc(actor), action, changes, note);
}

async function loadOrder(sellerId: Oid, orderId: string, session?: ClientSession | null): Promise<IOrder> {
  const id = toObjectId(orderId, "Order");
  const order = await Order.findOne({ _id: id, sellerId: oid(sellerId) }, null, { session: session ?? undefined }).lean<IOrder>();
  if (!order) throw notFound("Order not found");
  return order;
}

async function sellerSettings(sellerId: Oid, session?: ClientSession | null) {
  const seller = await User.findById(oid(sellerId), { settings: 1 }, { session: session ?? undefined }).lean();
  if (!seller) throw notFound("Seller not found");
  return {
    codLimit: seller.settings?.codLimit ?? DEFAULT_COD_LIMIT,
    confirmSlaHours: seller.settings?.confirmSlaHours ?? DEFAULT_CONFIRM_SLA_HOURS,
  };
}

type Selection = { name: string; option: string }[];
const lineKey = (productId: string, selection: Selection = []) =>
  `${productId}|${[...selection]
    .map((s) => `${s.name.toLowerCase()}=${s.option.toLowerCase()}`)
    .sort()
    .join("&")}`;

type LineSnapshot = Omit<IOrderItem, "_id" | "cancelledQuantity" | "returnedQuantity"> & { _id?: Types.ObjectId };

/**
 * Builds item snapshots: name, sku, image, unit price incl. variant modifiers. Lines already on
 * the order (same product + options) keep their original price when `existing` is given.
 */
async function buildLines(
  sellerId: Oid,
  items: { productId: string; quantity: number; variantSelection?: Selection }[],
  session: ClientSession,
  existing?: IOrderItem[]
): Promise<LineSnapshot[]> {
  const kept = new Map((existing ?? []).map((i) => [lineKey(i.productId.toString(), i.variantSelection), i]));
  const ids = [...new Set(items.map((i) => i.productId))];
  const products = await Product.find({ _id: { $in: ids.map(oid) }, sellerId: oid(sellerId) }, null, { session }).lean<IProduct[]>();
  const byId = new Map(products.map((p) => [p._id.toString(), p]));
  const errors: FieldErrors = {};

  const lines = items.map((item, index): LineSnapshot | null => {
    const prev = kept.get(lineKey(item.productId, item.variantSelection));
    if (prev) {
      return {
        _id: prev._id,
        productId: prev.productId,
        name: prev.name,
        sku: prev.sku ?? null,
        imageFileId: prev.imageFileId ?? null,
        variantSelection: prev.variantSelection,
        unitPrice: prev.unitPrice,
        quantity: item.quantity,
        lineTotal: prev.unitPrice * item.quantity,
        ...(prev.weightGrams !== undefined ? { weightGrams: prev.weightGrams } : {}),
      };
    }

    const product = byId.get(item.productId);
    if (!product) {
      errors[`items.${index}.productId`] = ["This product no longer exists"];
      return null;
    }
    if (product.archivedAt) {
      errors[`items.${index}.productId`] = [`${product.name} was removed from your products and can't be ordered`];
      return null;
    }
    if (product.status === "draft") {
      errors[`items.${index}.productId`] = [`${product.name} is a draft and can't be ordered`];
      return null;
    }

    const chosen = item.variantSelection ?? [];
    const selection: Selection = [];
    const variantErrors: string[] = [];
    for (const variant of product.variants ?? []) {
      const pick = chosen.find((c) => c.name.toLowerCase() === variant.name.toLowerCase());
      const option = pick && variant.options.find((o) => o.toLowerCase() === pick.option.toLowerCase());
      if (!pick) variantErrors.push(`Choose a ${variant.name.toLowerCase()}`);
      else if (!option) variantErrors.push(`"${pick.option}" isn't a ${variant.name.toLowerCase()} option`);
      else selection.push({ name: variant.name, option });
    }
    const unknown = chosen.filter((c) => !(product.variants ?? []).some((v) => v.name.toLowerCase() === c.name.toLowerCase()));
    if (unknown.length) variantErrors.push(`${product.name} has no ${unknown.map((u) => u.name).join(", ")} option`);
    if (variantErrors.length) {
      errors[`items.${index}.variantSelection`] = variantErrors;
      return null;
    }

    const unitPrice = unitPriceFor(product, selection);
    return {
      productId: product._id,
      name: product.name,
      sku: product.sku ?? null,
      imageFileId: product.images?.[0] ?? null,
      variantSelection: selection,
      unitPrice: Math.max(0, unitPrice),
      quantity: item.quantity,
      lineTotal: Math.max(0, unitPrice) * item.quantity,
      weightGrams: product.weightGrams,
    };
  });

  const keys = Object.keys(errors);
  if (keys.length) {
    const first = errors[keys[0]]?.[0] ?? "Some products can't be ordered";
    throw new HttpError(422, keys.length === 1 ? first : "Some products can't be ordered — check the highlighted lines", {
      code: ORDER_ERROR_CODES.PRODUCT_UNAVAILABLE,
      errors,
    });
  }
  return lines as LineSnapshot[];
}

/** Re-throws an OutOfStockError with field errors pointing at the order lines (`items.N.quantity`). */
function withLineErrors(error: OutOfStockError, lines: { productId: Types.ObjectId | string }[]): OutOfStockError {
  const errors: FieldErrors = {};
  for (const item of error.items) {
    lines.forEach((line, index) => {
      if (line.productId.toString() === item.productId) errors[`items.${index}.quantity`] = [stockShortfallText(item)];
    });
  }
  return new OutOfStockError(error.items, errors);
}

function computeTotals(lines: { lineTotal: number }[], shippingFee: number, discount: number) {
  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  if (discount > subtotal + shippingFee) {
    throw badRequest("Discount can't be more than the order amount", { discount: ["Discount can't be more than the order amount"] }, "VALIDATION_ERROR");
  }
  return { subtotal, shippingFee, discount, total: subtotal + shippingFee - discount };
}

function assertCodLimit(paymentMethod: PaymentMethod, total: number, codLimit: number) {
  if (paymentMethod === "cod" && total > codLimit) {
    const message = `Cash on delivery is limited to ${formatRs(codLimit)} per order. Ask for advance payment (bank transfer, JazzCash or EasyPaisa) or split the order.`;
    throw new HttpError(422, message, { code: ORDER_ERROR_CODES.COD_LIMIT, errors: { paymentMethod: [message] } });
  }
}

/** Units of each line the order still holds: ordered minus already returned (restocked or written off). */
export function unitsStillHeld(items: Pick<IOrderItem, "productId" | "quantity" | "returnedQuantity">[]) {
  return items.map((i) => ({ productId: i.productId, quantity: Math.max(0, i.quantity - (i.returnedQuantity ?? 0)) }));
}

const itemsSummary = (items:{ name: string; quantity: number; variantSelection?: { option: string }[] }[]) =>
  items.map((i) => `${i.quantity}× ${itemLabel(i)}`).join(", ");

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export interface CreateOrderOptions extends ServiceOptions {
  /** Conversation the order came from (AI agent / inbox). */
  conversationId?: Oid | null;
  now?: Date;
}

/**
 * Creates an order in one transaction: finds or creates the customer by phone (blocked → 422
 * CUSTOMER_BLOCKED), snapshots items, computes totals, enforces the seller's COD limit
 * (422 COD_LIMIT), reserves stock (409 OUT_OF_STOCK with `items.N.quantity` errors), assigns
 * the next `KRB-####` number, sets `confirmBy`, writes history + audit and notifies the seller.
 */
export async function createOrder(sellerId: Oid, input: CreateOrderInput, actor: Actor, options: CreateOrderOptions = {}): Promise<OrderDTO> {
  const data = createOrderSchema.parse(input);
  await connectDB();

  return runInTransaction(async (session) => {
    const now = options.now ?? new Date();
    const settings = await sellerSettings(sellerId, session);
    const customer = await resolveCustomerForOrder(sellerId, data.customer, data.shippingAddress, session);
    const lines = await buildLines(sellerId, data.items, session);
    const totals = computeTotals(lines, data.shippingFee, data.discount);
    assertCodLimit(data.paymentMethod, totals.total, settings.codLimit);
    await assertCodAllowedForRisk(sellerId, customer, data.paymentMethod, totals.total, { session });

    try {
      await reserveStock(sellerId, lines, { session });
    } catch (error) {
      if (isOutOfStockError(error)) throw withLineErrors(error, lines);
      throw error;
    }

    const orderNumber = await nextOrderNumber(oid(sellerId), session);
    const by = toActorDoc(actor);
    const [order] = await Order.create(
      [
        {
          sellerId: oid(sellerId),
          orderNumber,
          customerId: customer._id,
          customerSnapshot: { name: data.customer.name, phone: data.customer.phone, email: data.customer.email ?? customer.email ?? null },
          items: lines,
          ...totals,
          channel: data.channel as OrderChannel,
          conversationId: options.conversationId ? oid(options.conversationId) : null,
          paymentMethod: data.paymentMethod,
          paymentStatus: "unpaid",
          status: "pending",
          statusHistory: [{ status: "pending", at: now, by }],
          shippingAddress: data.shippingAddress,
          customerNote: data.customerNote,
          notes: data.note ? [{ text: data.note, at: now, by }] : [],
          auditLog: [audit(actor, "order.created", undefined, `${lines.length} line(s), ${formatRs(totals.total)}`)],
          stockReserved: true,
          confirmBy: new Date(now.getTime() + settings.confirmSlaHours * 60 * 60 * 1000),
          publicToken: randomToken(18),
          createdBy: by,
        },
      ],
      { session }
    );

    await refreshCustomerStats(sellerId, customer._id, { session });
    await Notification.create(
      [
        {
          sellerId: oid(sellerId),
          type: "new_order",
          severity: "success",
          title: `New order ${orderNumber} — ${formatRs(totals.total)}`,
          body: `${data.customer.name} · ${itemsSummary(lines)}`,
          link: `/dashboard/orders/${order._id.toString()}`,
          data: { orderId: order._id.toString(), orderNumber, total: totals.total, channel: data.channel },
          dedupeKey: `order:${order._id.toString()}:created`,
        },
      ],
      { session }
    );

    return toOrderDTO(order.toObject());
  }, options.session);
}

// ---------------------------------------------------------------------------
// Status changes
// ---------------------------------------------------------------------------

export interface TransitionOptions extends ServiceOptions {
  note?: string;
  /** Cancellation reason (stored on the order). */
  reason?: string;
  now?: Date;
}

const statusTimestamps: Partial<Record<OrderStatus, keyof IOrder>> = {
  confirmed: "confirmedAt",
  shipped: "shippedAt",
  delivered: "deliveredAt",
  cancelled: "cancelledAt",
  return_initiated: "returnInitiatedAt",
  returned: "returnedAt",
};

async function applyTransition(
  sellerId: Oid,
  order: IOrder,
  to: OrderStatus,
  actor: Actor,
  options: { note?: string; reason?: string; now?: Date; action?: string; auditNote?: string },
  session: ClientSession
): Promise<IOrder> {
  const from = order.status;
  if (from === to) throw new HttpError(409, `Order is already ${ORDER_STATUS_LABELS[to].toLowerCase()}`, { code: ORDER_ERROR_CODES.INVALID_TRANSITION });
  if (!canTransition(from, to)) {
    throw new HttpError(409, `A ${ORDER_STATUS_LABELS[from].toLowerCase()} order can't be marked ${ORDER_STATUS_LABELS[to].toLowerCase()}`, {
      code: ORDER_ERROR_CODES.INVALID_TRANSITION,
    });
  }
  if (to === "cancelled" && !isBeforePickup(order)) throw new HttpError(409, RTO_WARNING_MESSAGE, { code: ORDER_ERROR_CODES.RTO_WARNING });

  const now = options.now ?? new Date();
  const set: Record<string, unknown> = { status: to };
  const stamp = statusTimestamps[to];
  if (stamp) set[stamp] = now;
  if (to === "shipped" && !order.pickedUpAt) set.pickedUpAt = now;
  if (to === "cancelled") set.cancelReason = options.reason ?? null;

  // Stock goes back on the shelf when an order is cancelled or the parcel is back — every unit
  // exactly once: units a customer already sent back (Returns' "Item received", counted in
  // `returnedQuantity`, restocked or written off there) are skipped, and `stockReserved: false`
  // means the order holds no stock any more (nothing to release).
  if ((to === "cancelled" || to === "returned") && order.stockReserved) {
    await releaseStock(sellerId, unitsStillHeld(order.items), { session });
    set.stockReserved = false;
  }

  const by = toActorDoc(actor);
  const note = options.note ?? (to === "cancelled" ? options.reason : undefined);
  const res = await Order.updateOne(
    { _id: order._id, sellerId: oid(sellerId), status: from },
    {
      $set: set,
      $push: {
        statusHistory: { status: to, at: now, by, ...(note ? { note } : {}) },
        auditLog: audit(actor, options.action ?? "order.status_changed", { status: { from, to } }, options.auditNote ?? note),
      },
    },
    { session }
  );
  if (!res.matchedCount) throw new HttpError(409, "This order was just changed. Refresh and try again.", { code: ORDER_ERROR_CODES.ORDER_CHANGED });

  // Cash on delivery: delivered = the customer paid (see services/payments/cod.ts for the rule).
  if (to === "delivered") await recordCodOnDelivery(sellerId, order, now, actor, session);

  await refreshCustomerStats(sellerId, order.customerId, { session });
  return (await Order.findById(order._id, null, { session }).lean<IOrder>())!;
}

/**
 * Moves an order along the status machine (`canTransition`). Cancelled/returned restock;
 * timestamps are set per status. Invalid moves → 409 INVALID_TRANSITION; cancelling after
 * pickup → 409 RTO_WARNING (use `cancelOrder` with `acceptRto`).
 */
export async function transitionOrder(sellerId: Oid, orderId: string, to: OrderStatus, actor: Actor, options: TransitionOptions = {}): Promise<OrderDTO> {
  if (!isOrderStatus(to)) throw badRequest("Choose a valid status", { to: ["Choose a valid status"] }, "VALIDATION_ERROR");
  const parsed = transitionOrderSchema.parse({ to, note: options.note, reason: options.reason });
  await connectDB();
  return runInTransaction(async (session) => {
    const order = await loadOrder(sellerId, orderId, session);
    return toOrderDTO(await applyTransition(sellerId, order, to, actor, { ...parsed, now: options.now }, session));
  }, options.session);
}

export interface CancelOptions extends ServiceOptions {
  reason?: string;
  /** After pickup: accept return (RTO) charges and start the return instead. */
  acceptRto?: boolean;
  now?: Date;
}

/**
 * Before pickup: cancels and restocks. After pickup: refuses with 409 RTO_WARNING
 * ("This order is with the courier. Cancelling now sends the parcel back to you, and the courier charges for the return.") unless
 * `acceptRto: true`, which moves the order to `return_initiated`.
 */
export async function cancelOrder(sellerId: Oid, orderId: string, actor: Actor, options: CancelOptions = {}): Promise<OrderDTO> {
  const parsed = cancelOrderSchema.parse({ reason: options.reason, acceptRto: options.acceptRto } satisfies CancelOrderInput);
  await connectDB();
  return runInTransaction(async (session) => {
    const order = await loadOrder(sellerId, orderId, session);
    if (order.status === "cancelled") throw new HttpError(409, "This order is already cancelled", { code: ORDER_ERROR_CODES.INVALID_TRANSITION });

    if (isBeforePickup(order)) {
      return toOrderDTO(await applyTransition(sellerId, order, "cancelled", actor, { reason: parsed.reason, now: options.now, action: "order.cancelled" }, session));
    }
    if (order.status === "delivered") {
      throw new HttpError(409, "This order was delivered. Start a return instead.", { code: ORDER_ERROR_CODES.INVALID_TRANSITION });
    }
    if (!canTransition(order.status, "return_initiated")) {
      throw new HttpError(409, `A ${ORDER_STATUS_LABELS[order.status].toLowerCase()} order can't be cancelled`, { code: ORDER_ERROR_CODES.INVALID_TRANSITION });
    }
    if (!parsed.acceptRto) throw new HttpError(409, RTO_WARNING_MESSAGE, { code: ORDER_ERROR_CODES.RTO_WARNING });

    const note = `Cancelled after pickup — parcel coming back${parsed.reason ? `: ${parsed.reason}` : ""}`;
    return toOrderDTO(
      await applyTransition(
        sellerId,
        order,
        "return_initiated",
        actor,
        { note, now: options.now, action: "order.cancelled_after_pickup", auditNote: `${note} (return charges accepted)` },
        session
      )
    );
  }, options.session);
}

// ---------------------------------------------------------------------------
// Edit
// ---------------------------------------------------------------------------

/**
 * Edits customer, address, items, charges, payment method or customer note — only before pickup
 * (else 409 ORDER_LOCKED "Order is in transit — no changes possible"). Totals are recalculated,
 * stock is reserved/released by the quantity difference, and the audit entry lists each change.
 */
export async function updateOrder(sellerId: Oid, orderId: string, input: UpdateOrderInput, actor: Actor, options: ServiceOptions = {}): Promise<OrderDTO> {
  const data = updateOrderSchema.parse(input);
  await connectDB();

  return runInTransaction(async (session) => {
    const order = await loadOrder(sellerId, orderId, session);
    if (!isBeforePickup(order)) throw new HttpError(409, ORDER_LOCKED_MESSAGE, { code: ORDER_ERROR_CODES.ORDER_LOCKED });

    const settings = await sellerSettings(sellerId, session);
    const set: Record<string, unknown> = {};
    let customerId = order.customerId;
    let snapshot = { ...order.customerSnapshot };

    if (data.customer) {
      const samePhone = data.customer.phone === order.customerSnapshot.phone;
      if (!samePhone) {
        const customer = await resolveCustomerForOrder(sellerId, data.customer, data.shippingAddress, session);
        customerId = customer._id;
      }
      snapshot = { name: data.customer.name, phone: data.customer.phone, email: data.customer.email ?? (samePhone ? order.customerSnapshot.email : null) ?? null };
      set.customerId = customerId;
      set.customerSnapshot = snapshot;
    }

    let lines: (LineSnapshot | IOrderItem)[] = order.items;
    if (data.items) {
      lines = await buildLines(sellerId, data.items, session, order.items);
      if (order.stockReserved) {
        const before = new Map<string, number>();
        for (const i of order.items) before.set(i.productId.toString(), (before.get(i.productId.toString()) ?? 0) + i.quantity);
        const after = new Map<string, number>();
        for (const i of lines) after.set(i.productId.toString(), (after.get(i.productId.toString()) ?? 0) + i.quantity);
        const more: { productId: string; quantity: number }[] = [];
        const less: { productId: string; quantity: number }[] = [];
        for (const id of new Set([...before.keys(), ...after.keys()])) {
          const delta = (after.get(id) ?? 0) - (before.get(id) ?? 0);
          if (delta > 0) more.push({ productId: id, quantity: delta });
          if (delta < 0) less.push({ productId: id, quantity: -delta });
        }
        try {
          await reserveStock(sellerId, more, { session });
        } catch (error) {
          if (isOutOfStockError(error)) throw withLineErrors(error, lines);
          throw error;
        }
        await releaseStock(sellerId, less, { session });
      }
      set.items = lines;
    }

    if (data.shippingAddress) set.shippingAddress = data.shippingAddress;
    if (data.paymentMethod) set.paymentMethod = data.paymentMethod;
    const unset: Record<string, 1> = {};
    if (data.customerNote) set.customerNote = data.customerNote;
    else if (data.customerNote !== undefined) unset.customerNote = 1;

    const shippingFee = data.shippingFee ?? order.shippingFee ?? 0;
    const discount = data.discount ?? order.discount ?? 0;
    const totals = computeTotals(lines, shippingFee, discount);
    const paymentMethod = data.paymentMethod ?? order.paymentMethod;
    if (totals.total !== order.total || paymentMethod !== order.paymentMethod) assertCodLimit(paymentMethod, totals.total, settings.codLimit);
    Object.assign(set, totals);

    const view = (o: { customerSnapshot: IOrder["customerSnapshot"]; shippingAddress: IOrder["shippingAddress"]; items: { name: string; quantity: number; variantSelection?: { option: string }[] }[]; shippingFee: number; discount: number; subtotal: number; total: number; paymentMethod: PaymentMethod; customerNote?: string | null }) => ({
      customer: `${o.customerSnapshot.name} · ${displayPhone(o.customerSnapshot.phone)}`,
      address: addressLine(o.shippingAddress),
      items: itemsSummary(o.items),
      shippingFee: o.shippingFee,
      discount: o.discount,
      subtotal: o.subtotal,
      total: o.total,
      paymentMethod: PAYMENT_METHOD_LABELS[o.paymentMethod],
      customerNote: o.customerNote ?? "",
    });
    const before = view(order);
    const after = view({
      customerSnapshot: snapshot,
      shippingAddress: data.shippingAddress ?? order.shippingAddress,
      items: lines,
      ...totals,
      paymentMethod,
      customerNote: data.customerNote !== undefined ? data.customerNote ?? "" : order.customerNote,
    });
    const changes = diffChanges(before, after, Object.keys(before) as (keyof typeof before)[]);
    if (!Object.keys(changes).length) return toOrderDTO(order);
    // The booked parcel carries the cash to collect, the weight and the address: they must match.
    if (order.shipmentId && PARCEL_FIELDS.some((f) => f in changes)) {
      throw new HttpError(409, COURIER_BOOKED_MESSAGE, { code: ORDER_ERROR_CODES.COURIER_BOOKED });
    }

    const res = await Order.updateOne(
      { _id: order._id, sellerId: oid(sellerId), status: order.status, pickedUpAt: null },
      { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}), $push: { auditLog: audit(actor, "order.updated", changes) } },
      { session, runValidators: true }
    );
    if (!res.matchedCount) throw new HttpError(409, "This order was just changed. Refresh and try again.", { code: ORDER_ERROR_CODES.ORDER_CHANGED });

    await refreshCustomerStats(sellerId, order.customerId, { session });
    if (!customerId.equals(order.customerId)) await refreshCustomerStats(sellerId, customerId, { session });
    return toOrderDTO((await Order.findById(order._id, null, { session }).lean<IOrder>())!);
  }, options.session);
}

// ---------------------------------------------------------------------------
// Notes, reads
// ---------------------------------------------------------------------------

/** Adds an internal note (any status). Returns the note. */
export async function addNote(sellerId: Oid, orderId: string, text: string, actor: Actor, options: ServiceOptions = {}): Promise<OrderNoteDTO> {
  const data = orderNoteSchema.parse({ text });
  await connectDB();
  return runInTransaction(async (session) => {
    const order = await loadOrder(sellerId, orderId, session);
    const note = { _id: new Types.ObjectId(), text: data.text, at: new Date(), by: toActorDoc(actor) };
    await Order.updateOne(
      { _id: order._id, sellerId: oid(sellerId) },
      { $push: { notes: note, auditLog: audit(actor, "order.note_added", undefined, data.text.length > 140 ? `${data.text.slice(0, 140)}…` : data.text) } },
      { session }
    );
    return { id: note._id.toString(), text: note.text, at: note.at.toISOString(), by: toActorDTO(note.by) };
  }, options.session);
}

export async function getOrder(sellerId: Oid, orderId: string, options: ServiceOptions = {}): Promise<OrderDTO> {
  await connectDB();
  return toOrderDTO(await loadOrder(sellerId, orderId, options.session));
}

/** Order by its number (`KRB-1042` or `1042`) — for the agent's "order kahan hai?" lookups. */
export async function getOrderByNumber(sellerId: Oid, orderNumber: string): Promise<OrderDTO | null> {
  await connectDB();
  const digits = orderNumber.replace(/\D/g, "");
  if (!digits) return null;
  const order = await Order.findOne({ sellerId: oid(sellerId), orderNumber: formatOrderNumber(Number(digits)) }).lean<IOrder>();
  return order ? toOrderDTO(order) : null;
}

/** Audit log, newest first. */
export async function getOrderAudit(sellerId: Oid, orderId: string): Promise<AuditEntryDTO[]> {
  await connectDB();
  const order = await loadOrder(sellerId, orderId);
  return (order.auditLog ?? []).map(toAuditDTO).reverse();
}

const LIST_PROJECTION = { auditLog: 0, notes: 0, statusHistory: 0 } as const;

/** Paginated list + counts per status (same filters, ignoring status) for the tabs. */
export async function listOrders(sellerId: Oid, filters: OrderListFilters = {}): Promise<OrderListDTO> {
  const q = orderListQuerySchema.parse(filters);
  await connectDB();
  const filter = buildOrderFilter(sellerId, q);
  const [rows, total, grouped] = await Promise.all([
    Order.find(filter, LIST_PROJECTION)
      .sort({ createdAt: -1, _id: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean<IOrder[]>(),
    Order.countDocuments(filter),
    Order.aggregate<{ _id: OrderStatus; n: number }>([{ $match: buildOrderFilter(sellerId, q, false) }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  const counts = { all: 0, pending: 0, confirmed: 0, processing: 0, shipped: 0, delivered: 0, cancelled: 0, return_initiated: 0, returned: 0 } as OrderStatusCounts;
  for (const g of grouped) {
    counts[g._id] = g.n;
    counts.all += g.n;
  }
  return { ...paginated(rows.map(toOrderSummary), total, { page: q.page, limit: q.limit }), counts };
}

export { exportOrdersCsv } from "./csv";
