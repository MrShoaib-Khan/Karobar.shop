/**
 * Refunds (Phase 3C). Karobar is the middleman: couriers never refund, the seller does.
 *
 *   createRefund → pending → completeRefund (seller enters the wallet/bank reference) | failRefund
 *
 * - Prepaid orders go back to the original method (manual in V1: the seller pays and enters the
 *   reference; automated later when a gateway refund API exists).
 * - COD orders are refunded by JazzCash / bank transfer (EasyPaisa too when it is switched on) to the customer's details.
 * - The amount can't exceed what the customer paid minus what is already refunded or pending.
 * - Completing a refund updates the order's `amountRefunded` + `paymentStatus`, writes a `refund`
 *   ledger entry (debit), completes the linked return request and texts the customer.
 */
import { Types, type ClientSession } from "mongoose";

import { PAYMENT_METHOD_LABELS, type RefundMethod } from "@/constants/payments";
import { HttpError, badRequest, conflict, notFound, paginated, toObjectId } from "@/lib/api";
import type { Actor } from "@/lib/audit";
import { decryptMaybe, encrypt } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { LedgerEntry } from "@/models/LedgerEntry";
import { Order, type IOrder } from "@/models/Order";
import { Refund, type IRefund, type RefundSource } from "@/models/Refund";
import { ReturnRequest } from "@/models/ReturnRequest";
import type { RefundDTO } from "@/types/returns";
import { completeRefundSchema, createRefundSchema, failRefundSchema, refundListQuerySchema, SELLER_REFUND_METHODS } from "@/validators/returns";

import { runInTransaction } from "../inventory/transaction";
import { audit, iso, itemsValue, loadSellerOrder, oid, paidOnOrder, toActorDoc, type Oid, type ServiceOptions } from "../returns/common";
import { notifySeller, smsCustomer } from "../returns/notify";

export const REFUND_ERROR_CODES = {
  NOTHING_TO_REFUND: "NOTHING_TO_REFUND",
  REFUND_TOO_LARGE: "REFUND_TOO_LARGE",
  INVALID_METHOD: "INVALID_REFUND_METHOD",
  NOT_PENDING: "REFUND_NOT_PENDING",
} as const;

export const REFUND_METHOD_LABELS: Record<RefundMethod, string> = {
  jazzcash: "JazzCash",
  easypaisa: "EasyPaisa",
  bank_transfer: "Bank transfer",
  stripe: "Card",
  cash: "Cash",
  store_credit: "Store credit",
};

const formatRs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-US")}`;

// ---------------------------------------------------------------------------
// Amounts
// ---------------------------------------------------------------------------

export interface RefundBalance {
  /** What the customer paid (prepaid amount, or the COD amount collected by the rider). */
  paid: number;
  refunded: number;
  pending: number;
  /** paid − refunded − pending (never negative). */
  refundable: number;
}

export async function refundBalance(order: Pick<IOrder, "_id" | "sellerId" | "paymentMethod" | "amountPaid" | "amountRefunded" | "total" | "deliveredAt">, session?: ClientSession | null): Promise<RefundBalance> {
  const pendingRows = await Refund.find({ sellerId: order.sellerId, orderId: order._id, status: "pending" }, { amount: 1 }, { session: session ?? undefined }).lean();
  const pending = pendingRows.reduce((s, r) => s + r.amount, 0);
  const paid = paidOnOrder(order);
  const refunded = order.amountRefunded ?? 0;
  return { paid, refunded, pending, refundable: Math.max(0, paid - refunded - pending) };
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

type OrderBits = Pick<IOrder, "orderNumber" | "customerSnapshot">;

export function toRefundDTO(r: IRefund, order?: OrderBits | null): RefundDTO {
  return {
    id: r._id.toString(),
    orderId: r.orderId.toString(),
    orderNumber: order?.orderNumber ?? "",
    customerName: order?.customerSnapshot?.name ?? "",
    returnRequestId: r.returnRequestId ? r.returnRequestId.toString() : null,
    amount: r.amount,
    method: r.method,
    toOriginalMethod: Boolean(r.toOriginalMethod),
    status: r.status,
    source: r.source ?? "manual",
    reason: r.reason ?? null,
    reference: r.reference ?? null,
    destination: r.destination
      ? { accountTitle: r.destination.accountTitle ?? null, accountNumber: decryptMaybe(r.destination.accountNumber ?? null), bankName: r.destination.bankName ?? null }
      : null,
    items: (r.items ?? []).map((i) => ({ orderItemId: i.orderItemId.toString(), name: i.name, quantity: i.quantity })),
    failureReason: r.failureReason ?? null,
    completedAt: iso(r.completedAt),
    createdAt: iso(r.createdAt)!,
  };
}

async function withOrders(rows: IRefund[], session?: ClientSession | null): Promise<RefundDTO[]> {
  const ids = [...new Set(rows.map((r) => r.orderId.toString()))].map((id) => new Types.ObjectId(id));
  const orders = await Order.find({ _id: { $in: ids } }, { orderNumber: 1, customerSnapshot: 1 }, { session: session ?? undefined }).lean<(OrderBits & { _id: Types.ObjectId })[]>();
  const byId = new Map(orders.map((o) => [o._id.toString(), o]));
  return rows.map((r) => toRefundDTO(r, byId.get(r.orderId.toString())));
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export interface CreateRefundInput {
  /** Integer PKR, ≥ 1. */
  amount: number;
  /** Item-level refund; quantities can't exceed the order's quantities. */
  items?: { orderItemId: string; quantity: number }[];
  /** `original` = the order's prepaid method; COD orders use jazzcash / easypaisa / bank_transfer / cash. */
  method: (typeof SELLER_REFUND_METHODS)[number];
  reason: string;
  destination?: { accountTitle?: string | null; accountNumber?: string | null; bankName?: string | null } | null;
}

export interface CreateRefundOptions extends ServiceOptions {
  returnRequestId?: Oid | null;
  source?: RefundSource;
}

/**
 * Records a pending refund for an order. Throws 409 NOTHING_TO_REFUND when nothing was paid,
 * 422 REFUND_TOO_LARGE when the amount exceeds paid − refunded − pending (or the items' value),
 * 400 INVALID_REFUND_METHOD for "original" on a COD order.
 */
export async function createRefund(sellerId: Oid, orderId: string | Types.ObjectId, input: CreateRefundInput, actor: Actor, options: CreateRefundOptions = {}): Promise<RefundDTO> {
  const data = createRefundSchema.parse({ ...input, orderId: orderId.toString() });
  await connectDB();

  return runInTransaction(async (session) => {
    const order = await loadSellerOrder(sellerId, data.orderId, session);
    const balance = await refundBalance(order, session);
    if (balance.paid <= 0) {
      throw new HttpError(409, "Nothing to refund — the customer hasn't paid for this order yet.", { code: REFUND_ERROR_CODES.NOTHING_TO_REFUND });
    }
    if (balance.refundable <= 0) {
      throw new HttpError(409, "This order is already fully refunded (or the refund is waiting to be paid).", { code: REFUND_ERROR_CODES.NOTHING_TO_REFUND });
    }

    // Items: quantities within the order, amount within their value (unless the whole order is refunded).
    const itemDocs: IRefund["items"] = [];
    if (data.items?.length) {
      const byId = new Map(order.items.map((i) => [i._id.toString(), i]));
      for (const [index, it] of data.items.entries()) {
        const line = byId.get(it.orderItemId);
        if (!line) throw badRequest("That item isn't on this order", { [`items.${index}.orderItemId`]: ["Not on this order"] }, "VALIDATION_ERROR");
        if (it.quantity > line.quantity) {
          throw badRequest(`Only ${line.quantity} × ${line.name} on this order`, { [`items.${index}.quantity`]: [`At most ${line.quantity}`] }, "VALIDATION_ERROR");
        }
        itemDocs.push({ orderItemId: line._id, name: line.name, quantity: it.quantity });
      }
      const wholeOrder = order.items.every((line) => (data.items ?? []).filter((x) => x.orderItemId === line._id.toString()).reduce((s, x) => s + x.quantity, 0) >= line.quantity);
      const value = itemsValue(order, data.items);
      if (!wholeOrder && data.amount > value) {
        const message = `The refund can't be more than the items' value (${formatRs(value)}).`;
        throw new HttpError(422, message, { code: REFUND_ERROR_CODES.REFUND_TOO_LARGE, errors: { amount: [message] } });
      }
    }
    if (data.amount > balance.refundable) {
      const message = `You can refund at most ${formatRs(balance.refundable)} (paid ${formatRs(balance.paid)}${balance.refunded ? `, already refunded ${formatRs(balance.refunded)}` : ""}${balance.pending ? `, ${formatRs(balance.pending)} waiting to be paid` : ""}).`;
      throw new HttpError(422, message, { code: REFUND_ERROR_CODES.REFUND_TOO_LARGE, errors: { amount: [message] } });
    }

    let method: RefundMethod;
    let toOriginalMethod = false;
    if (data.method === "original") {
      if (order.paymentMethod === "cod") {
        const message = "Cash-on-delivery orders are refunded by JazzCash or bank transfer.";
        throw badRequest(message, { method: [message] }, REFUND_ERROR_CODES.INVALID_METHOD);
      }
      method = order.paymentMethod;
      toOriginalMethod = true;
    } else {
      method = data.method;
    }

    const dest = data.destination;
    const destination =
      dest && (dest.accountNumber || dest.accountTitle)
        ? { accountTitle: dest.accountTitle ?? null, accountNumber: dest.accountNumber ? encrypt(dest.accountNumber) : null, bankName: dest.bankName ?? null }
        : null;

    const [refund] = await Refund.create(
      [
        {
          sellerId: oid(sellerId),
          orderId: order._id,
          customerId: order.customerId,
          returnRequestId: options.returnRequestId ? oid(options.returnRequestId) : null,
          amount: data.amount,
          method,
          toOriginalMethod,
          status: "pending",
          reason: data.reason,
          destination,
          items: itemDocs,
          source: options.source ?? "manual",
          createdBy: toActorDoc(actor),
          auditLog: [audit(actor, "refund.created", undefined, `${formatRs(data.amount)} by ${REFUND_METHOD_LABELS[method]}`)],
        },
      ],
      { session }
    );
    await Order.updateOne(
      { _id: order._id, sellerId: oid(sellerId) },
      { $push: { auditLog: audit(actor, "refund.created", undefined, `${formatRs(data.amount)} refund recorded (${REFUND_METHOD_LABELS[method]}) — ${data.reason}`) } },
      { session }
    );
    // Refunds the seller didn't type in themselves (cancellations, returns, exchanges) are money
    // they now owe the customer: tell them once, with a link to the refunds list.
    if ((options.source ?? "manual") !== "manual") {
      await notifySeller(
        sellerId,
        {
          type: "refund_due",
          title: `Refund due: ${formatRs(data.amount)} for ${order.orderNumber}`,
          body: `${order.customerSnapshot?.name ?? "Customer"} — ${data.reason}. Send it by ${REFUND_METHOD_LABELS[method]}, then mark it paid.`,
          link: "/dashboard/returns?tab=refunds",
          severity: "warning",
          data: { orderId: order._id.toString(), refundId: refund._id.toString() },
          dedupeKey: `refund:${refund._id.toString()}:due`,
        },
        session
      );
    }
    return toRefundDTO(refund.toObject(), order);
  }, options.session);
}

// ---------------------------------------------------------------------------
// Complete / fail
// ---------------------------------------------------------------------------

async function loadRefund(sellerId: Oid, refundId: string, session?: ClientSession | null): Promise<IRefund> {
  const id = toObjectId(refundId, "Refund");
  const refund = await Refund.findOne({ _id: id, sellerId: oid(sellerId) }, null, { session: session ?? undefined }).lean<IRefund>();
  if (!refund) throw notFound("Refund not found");
  return refund;
}

/** Marks a return request completed once nothing is left to do (item back if needed, no pending refunds). */
export async function settleReturnRequest(sellerId: Oid, requestId: Types.ObjectId, actor: Actor, session: ClientSession): Promise<boolean> {
  const req = await ReturnRequest.findOne({ _id: requestId, sellerId: oid(sellerId) }, null, { session }).lean();
  if (!req || !["approved", "partially_approved", "received"].includes(req.status)) return false;
  if (req.requiresReturn && !req.receivedAt) return false;
  const pending = await Refund.countDocuments({ sellerId: oid(sellerId), returnRequestId: req._id, status: "pending" }, { session });
  if (pending > 0) return false;
  const res = await ReturnRequest.updateOne(
    { _id: req._id, status: req.status },
    {
      $set: { status: "completed" },
      $push: { statusHistory: { status: "completed", at: new Date(), by: toActorDoc(actor) }, auditLog: audit(actor, "return.completed") },
    },
    { session }
  );
  return res.modifiedCount === 1;
}

/**
 * Seller paid the refund: pending → completed. Updates the order (`amountRefunded`,
 * `paymentStatus` partially_refunded | refunded), writes the `refund` ledger entry and texts the customer.
 */
export async function completeRefund(sellerId: Oid, refundId: string, input: { reference: string }, actor: Actor, options: ServiceOptions = {}): Promise<RefundDTO> {
  const data = completeRefundSchema.parse(input);
  await connectDB();
  const now = options.now ?? new Date();

  const { dto, order } = await runInTransaction(async (session) => {
    const refund = await loadRefund(sellerId, refundId, session);
    if (refund.status !== "pending") throw new HttpError(409, `This refund is already ${refund.status}.`, { code: REFUND_ERROR_CODES.NOT_PENDING });
    const order = await loadSellerOrder(sellerId, refund.orderId, session);

    const paid = paidOnOrder(order);
    const refunded = (order.amountRefunded ?? 0) + refund.amount;
    if (refunded > paid) {
      throw new HttpError(422, `This would refund more than the customer paid (${formatRs(paid)}).`, { code: REFUND_ERROR_CODES.REFUND_TOO_LARGE });
    }
    const paymentStatus = refunded >= paid ? "refunded" : "partially_refunded";

    const [entry] = await LedgerEntry.create(
      [
        {
          sellerId: oid(sellerId),
          type: "refund",
          direction: "debit",
          amount: refund.amount,
          status: "settled",
          orderId: order._id,
          refundId: refund._id,
          reference: data.reference,
          description: `Refund to customer — ${order.orderNumber} (${REFUND_METHOD_LABELS[refund.method]})`,
          occurredAt: now,
          settledAt: now,
          createdBy: toActorDoc(actor),
          metadata: { source: refund.source ?? "manual", toOriginalMethod: Boolean(refund.toOriginalMethod), returnRequestId: refund.returnRequestId?.toString() ?? null },
        },
      ],
      { session }
    );

    const updated = await Refund.findOneAndUpdate(
      { _id: refund._id, status: "pending" },
      {
        $set: { status: "completed", reference: data.reference, completedAt: now, markedBy: toActorDoc(actor), ledgerEntryId: entry._id },
        $push: { auditLog: audit(actor, "refund.completed", undefined, `Reference ${data.reference}`) },
      },
      { session, returnDocument: "after" }
    ).lean<IRefund>();
    if (!updated) throw new HttpError(409, "This refund was just changed. Refresh and try again.", { code: REFUND_ERROR_CODES.NOT_PENDING });

    const res = await Order.updateOne(
      { _id: order._id, sellerId: oid(sellerId), amountRefunded: order.amountRefunded ?? 0 },
      {
        $set: { amountRefunded: refunded, paymentStatus },
        $push: {
          auditLog: audit(actor, "refund.completed", { amountRefunded: { from: order.amountRefunded ?? 0, to: refunded }, paymentStatus: { from: order.paymentStatus, to: paymentStatus } }, `${formatRs(refund.amount)} refunded — ref ${data.reference}`),
        },
      },
      { session }
    );
    if (!res.matchedCount) throw new HttpError(409, "This order was just changed. Refresh and try again.", { code: "ORDER_CHANGED" });

    if (refund.returnRequestId) await settleReturnRequest(sellerId, refund.returnRequestId, actor, session);
    return { dto: toRefundDTO(updated, order), order };
  }, options.session);

  const via = dto.method === "store_credit" ? "as store credit" : `by ${REFUND_METHOD_LABELS[dto.method]}`;
  await smsCustomer(sellerId, order, `Your refund of ${formatRs(dto.amount)} for order ${order.orderNumber} has been sent ${via} (ref ${data.reference}).`);
  return dto;
}

/** The payment didn't go through (wrong account etc.): pending → failed. A new refund can be recorded. */
export async function failRefund(sellerId: Oid, refundId: string, input: { reason: string }, actor: Actor): Promise<RefundDTO> {
  const data = failRefundSchema.parse(input);
  await connectDB();
  return runInTransaction(async (session) => {
    const refund = await loadRefund(sellerId, refundId, session);
    if (refund.status !== "pending") throw new HttpError(409, `This refund is already ${refund.status}.`, { code: REFUND_ERROR_CODES.NOT_PENDING });
    const updated = await Refund.findOneAndUpdate(
      { _id: refund._id, status: "pending" },
      { $set: { status: "failed", failureReason: data.reason, markedBy: toActorDoc(actor) }, $push: { auditLog: audit(actor, "refund.failed", undefined, data.reason) } },
      { session, returnDocument: "after" }
    ).lean<IRefund>();
    if (!updated) throw conflict("This refund was just changed. Refresh and try again.", REFUND_ERROR_CODES.NOT_PENDING);
    const order = await loadSellerOrder(sellerId, refund.orderId, session);
    await Order.updateOne({ _id: order._id }, { $push: { auditLog: audit(actor, "refund.failed", undefined, `${formatRs(refund.amount)}: ${data.reason}`) } }, { session });
    return toRefundDTO(updated, order);
  });
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function listRefunds(sellerId: Oid, query: Record<string, unknown> = {}) {
  const q = refundListQuerySchema.parse(query);
  await connectDB();
  const filter: Record<string, unknown> = { sellerId: oid(sellerId) };
  if (q.status !== "all") filter.status = q.status;
  if (q.orderId) filter.orderId = new Types.ObjectId(q.orderId);
  const [rows, total] = await Promise.all([
    Refund.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean<IRefund[]>(),
    Refund.countDocuments(filter),
  ]);
  return paginated(await withOrders(rows), total, { page: q.page, limit: q.limit });
}

export async function getRefund(sellerId: Oid, refundId: string): Promise<RefundDTO> {
  await connectDB();
  const refund = await loadRefund(sellerId, refundId);
  const [dto] = await withOrders([refund]);
  return dto;
}

export async function refundsForOrder(sellerId: Oid, orderId: Types.ObjectId, session?: ClientSession | null): Promise<RefundDTO[]> {
  const rows = await Refund.find({ sellerId: oid(sellerId), orderId }, null, { session: session ?? undefined }).sort({ createdAt: -1 }).lean<IRefund[]>();
  return withOrders(rows, session);
}

/** Plain-words label for where a refund goes, e.g. "JazzCash (original payment)". */
export function refundMethodText(r: Pick<RefundDTO, "method" | "toOriginalMethod">): string {
  const label = r.method in PAYMENT_METHOD_LABELS ? REFUND_METHOD_LABELS[r.method] : r.method;
  return r.toOriginalMethod ? `${label} (original payment)` : label;
}
