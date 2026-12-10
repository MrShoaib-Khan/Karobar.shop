/**
 * Seller side of return requests: list (tabs), detail, approve (refund full/partial, exchange,
 * replacement), reject, ask for more info, item received (restock or write off), escalation to
 * Karobar support — and the per-order summary for the order screen.
 *
 *   requested ─┬─ approve ─→ approved / partially_approved ─(item back)→ received ─(refund paid)→ completed
 *              ├─ reject ──→ rejected (reason shown to the customer)
 *              └─ ask info → still requested, waiting for the customer
 *   requested / disputes ─ escalate → escalated (Karobar support; the seller can still approve/reject)
 */
import { Types, type ClientSession } from "mongoose";

import { RETURN_REASON_LABELS } from "@/constants/returns";
import { HttpError, badRequest, notFound, paginated, toObjectId } from "@/lib/api";
import type { Actor } from "@/lib/audit";
import { decryptMaybe } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { Claim, type IClaim } from "@/models/Claim";
import { Customer } from "@/models/Customer";
import { Order, type IOrder } from "@/models/Order";
import { Product, unitPriceFor } from "@/models/Product";
import { Refund } from "@/models/Refund";
import { ReturnRequest, type IReturnRequest } from "@/models/ReturnRequest";
import type { CreateOrderInput } from "@/validators/orders";
import type { OrderReturnsDTO, ReturnCounts, ReturnDetailDTO, ReturnListDTO, ReturnTab } from "@/types/returns";
import {
  approveReturnSchema,
  escalateSchema,
  receiveReturnSchema,
  rejectReturnSchema,
  requestInfoSchema,
  returnListQuerySchema,
  type ApproveReturnInput,
  type ReturnListQuery,
} from "@/validators/returns";

import { releaseStock } from "../inventory";
import { runInTransaction } from "../inventory/transaction";
import { createOrder, transitionOrder } from "../orders";
import { createRefund, refundBalance, refundsForOrder, settleReturnRequest } from "../refunds";
import { getCustomerRisk, recomputeRisk, toRiskDTO } from "../risk";

import { refreshDisputedFlag } from "./claims";
import { audit, iso, itemsValue, loadSellerOrder, oid, orderPhone, toActorDoc, type Oid, type ServiceOptions } from "./common";
import { appUrl, smsCustomer, trackPath } from "./notify";
import { loadPolicy, type EffectivePolicy } from "./policy";
import { toClaimDTO, toReturnDetailBase, toReturnSummary } from "./serialize";

const formatRs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-US")}`;
const CLOSED = ["completed", "rejected", "cancelled"];
const REVIEWABLE: IReturnRequest["status"][] = ["requested", "escalated"];

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------

export function tabFilter(sellerId: Oid, tab: Exclude<ReturnTab, "refunds">): Record<string, unknown> {
  const base = { sellerId: oid(sellerId) };
  switch (tab) {
    case "needs_review":
      return { ...base, status: "requested", isDispute: { $ne: true } };
    case "awaiting_item":
      return { ...base, status: { $in: ["approved", "partially_approved"] }, requiresReturn: { $ne: false }, receivedAt: null };
    case "completed":
      return { ...base, status: { $in: CLOSED } };
    case "disputes":
      return { ...base, $or: [{ isDispute: true, status: { $nin: CLOSED } }, { status: "escalated" }] };
  }
}

export async function returnCounts(sellerId: Oid): Promise<ReturnCounts> {
  const [needs_review, awaiting_item, completed, disputeRequests, refunds, claims] = await Promise.all([
    ReturnRequest.countDocuments(tabFilter(sellerId, "needs_review")),
    ReturnRequest.countDocuments(tabFilter(sellerId, "awaiting_item")),
    ReturnRequest.countDocuments(tabFilter(sellerId, "completed")),
    ReturnRequest.countDocuments(tabFilter(sellerId, "disputes")),
    Refund.countDocuments({ sellerId: oid(sellerId), status: "pending" }),
    Claim.countDocuments({ sellerId: oid(sellerId), status: { $in: ["open", "filed"] } }),
  ]);
  return { needs_review, awaiting_item, refunds, completed, disputes: disputeRequests + claims };
}

/** Requests for a tab (the "refunds" tab lists refunds — use `listRefunds`). */
export async function listReturns(sellerId: Oid, query: ReturnListQuery = {}): Promise<ReturnListDTO> {
  const q = returnListQuerySchema.parse(query);
  await connectDB();
  const tab = q.tab === "refunds" ? "needs_review" : q.tab;
  const filter = tabFilter(sellerId, tab);
  if (q.search) {
    const digits = q.search.replace(/\D/g, "");
    const orders = await Order.find(
      { sellerId: oid(sellerId), $or: [{ "customerSnapshot.name": { $regex: q.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }, ...(digits ? [{ orderNumber: { $regex: `${digits}$` } }] : [])] },
      { _id: 1 }
    )
      .limit(500)
      .lean();
    filter.orderId = { $in: orders.map((o) => o._id) };
  }
  const [rows, total, counts] = await Promise.all([
    ReturnRequest.find(filter, { auditLog: 0 })
      .sort({ updatedAt: -1, _id: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean<IReturnRequest[]>(),
    ReturnRequest.countDocuments(filter),
    returnCounts(sellerId),
  ]);
  const orders = await Order.find({ _id: { $in: rows.map((r) => r.orderId) } }, { orderNumber: 1, customerSnapshot: 1 }).lean();
  const byId = new Map(orders.map((o) => [o._id.toString(), o]));
  return { ...paginated(rows.map((r) => toReturnSummary(r, byId.get(r.orderId.toString()))), total, { page: q.page, limit: q.limit }), counts };
}

// ---------------------------------------------------------------------------
// Detail
// ---------------------------------------------------------------------------

async function loadRequest(sellerId: Oid, id: string, session?: ClientSession | null): Promise<IReturnRequest> {
  const _id = toObjectId(id, "Return request");
  const req = await ReturnRequest.findOne({ _id, sellerId: oid(sellerId) }, null, { session: session ?? undefined }).lean<IReturnRequest>();
  if (!req) throw notFound("Return request not found");
  return req;
}

export async function getReturn(sellerId: Oid, id: string): Promise<ReturnDetailDTO> {
  await connectDB();
  const req = await loadRequest(sellerId, id);
  const order = await loadSellerOrder(sellerId, req.orderId);
  const [refunds, claims, replacement, risk] = await Promise.all([
    refundsForOrder(sellerId, order._id).then((rows) => rows.filter((r) => r.returnRequestId === req._id.toString())),
    Claim.find({ sellerId: oid(sellerId), orderId: order._id }).sort({ createdAt: -1 }).lean<IClaim[]>(),
    req.reshipOrderId ? Order.findOne({ _id: req.reshipOrderId, sellerId: oid(sellerId) }, { orderNumber: 1, total: 1 }).lean() : null,
    getCustomerRisk(sellerId, req.customerId.toString()).catch(() => null),
  ]);
  return {
    ...toReturnDetailBase(req, order),
    refunds,
    claims: claims.map((c) => toClaimDTO(c, order)),
    replacementOrder: replacement ? { id: replacement._id.toString(), orderNumber: replacement.orderNumber, total: replacement.total } : null,
    risk,
    order: {
      id: order._id.toString(),
      orderNumber: order.orderNumber,
      status: order.status,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      total: order.total,
      amountPaid: order.amountPaid ?? 0,
      amountRefunded: order.amountRefunded ?? 0,
      deliveredAt: iso(order.deliveredAt),
      courier: order.courier ?? null,
      trackingNumber: order.trackingNumber ?? null,
    },
  };
}

// ---------------------------------------------------------------------------
// Approve
// ---------------------------------------------------------------------------

/** Refund method from the policy: prepaid → original method, COD → the customer's account (or bank transfer). */
export function defaultRefundMethod(order: Pick<IOrder, "paymentMethod">, policy: Pick<EffectivePolicy, "refundMethod">, req: Pick<IReturnRequest, "refundAccount">) {
  if (policy.refundMethod === "store_credit") return "store_credit" as const;
  if (order.paymentMethod !== "cod" && policy.refundMethod === "original_payment") return "original" as const;
  return req.refundAccount?.method ?? "bank_transfer";
}

function refundDestination(req: Pick<IReturnRequest, "refundAccount">) {
  if (!req.refundAccount) return null;
  // Stored encrypted on the request; createRefund encrypts again, so pass the plaintext.
  return { accountTitle: req.refundAccount.accountTitle, accountNumber: decryptMaybe(req.refundAccount.accountNumber), bankName: req.refundAccount.bankName ?? null };
}

function pushStatus(actor: Actor, status: IReturnRequest["status"], action: string, note?: string) {
  return { statusHistory: { status, at: new Date(), by: toActorDoc(actor), ...(note ? { note } : {}) }, auditLog: audit(actor, action, undefined, note) };
}

/**
 * Approves a request:
 * - `refund`: full (value of the approved items) or a partial `amount`. With `requiresReturn`
 *   the refund is recorded when the item comes back; otherwise right away (pending until paid).
 * - `reship`: a free replacement of the same items (wrong item / damaged → at the seller's cost).
 * - `exchange`: different items; the price difference is shown — the customer pays it on delivery,
 *   or the seller refunds it.
 * Approving a full return of a delivered order moves the order to `return_initiated`.
 */
export async function approveReturn(sellerId: Oid, id: string, input: ApproveReturnInput, actor: Actor, options: ServiceOptions = {}): Promise<ReturnDetailDTO> {
  const data = approveReturnSchema.parse(input);
  await connectDB();

  const { order, smsText } = await runInTransaction(async (session) => {
    const req = await loadRequest(sellerId, id, session);
    if (!REVIEWABLE.includes(req.status)) throw new HttpError(409, `This request is already ${req.status.replace(/_/g, " ")}.`, { code: "INVALID_RETURN_STATUS" });
    const order = await loadSellerOrder(sellerId, req.orderId, session);
    const policy = await loadPolicy(sellerId, { session });
    const requiresReturn = req.isDispute ? false : data.requiresReturn;

    // Approved quantities (default: what the customer asked for); never more than requested.
    const approved = req.items.map((it) => {
      const given = data.items?.find((x) => x.orderItemId === it.orderItemId.toString());
      return { orderItemId: it.orderItemId, productId: it.productId, name: it.name, requested: it.quantity, quantity: given ? given.quantity : it.quantity };
    });
    for (const [index, it] of approved.entries()) {
      if (it.quantity > it.requested) throw badRequest(`The customer asked to return ${it.requested} × ${it.name}`, { [`items.${index}.quantity`]: [`At most ${it.requested}`] }, "VALIDATION_ERROR");
    }
    const approvedItems = approved.filter((it) => it.quantity > 0);
    if (!approvedItems.length) throw badRequest("Approve at least one item — or reject the request", { items: ["Approve at least one item"] }, "VALIDATION_ERROR");
    const itemsVal = itemsValue(order, approvedItems);
    let partial = approvedItems.length < req.items.length || approvedItems.some((it) => it.quantity < it.requested);

    const set: Record<string, unknown> = {
      items: req.items.map((it) => ({ ...it, approvedQuantity: approved.find((a) => a.orderItemId.equals(it.orderItemId))?.quantity ?? 0 })),
      resolution: data.resolution,
      requiresReturn,
      sellerNote: data.note ?? null,
    };
    if (req.escalation && !req.escalation.resolvedAt) set.escalation = { ...req.escalation, resolvedAt: new Date(), resolution: `Approved by the seller (${data.resolution})` };

    let instructions = data.instructions ?? null;
    let smsText: string;
    let pendingRefund = false;

    if (data.resolution === "refund") {
      const amount = data.amount ?? itemsVal;
      const balance = await refundBalance(order, session);
      if (amount < 1) throw badRequest("Enter the refund amount", { amount: ["Enter the refund amount"] }, "VALIDATION_ERROR");
      if (amount > balance.refundable) {
        const message = balance.refundable > 0 ? `You can refund at most ${formatRs(balance.refundable)} on this order.` : "Nothing can be refunded — the customer hasn't paid for this order.";
        throw new HttpError(422, message, { code: "REFUND_TOO_LARGE", errors: { amount: [message] } });
      }
      if (amount < itemsVal) partial = true;
      set.approvedAmount = amount;
      if (!requiresReturn) {
        await createRefund(
          sellerId,
          order._id,
          { amount, method: defaultRefundMethod(order, policy, req), reason: `Return approved — ${RETURN_REASON_LABELS[req.reason]}`, items: approvedItems.map((a) => ({ orderItemId: a.orderItemId.toString(), quantity: a.quantity })), destination: refundDestination(req) },
          actor,
          { session, returnRequestId: req._id, source: "return" }
        );
        pendingRefund = true;
      }
      smsText = requiresReturn
        ? `Your return for order ${order.orderNumber} is approved (refund ${formatRs(amount)} after the item reaches the seller).`
        : `Your request for order ${order.orderNumber} is approved. Refund of ${formatRs(amount)} is on the way.`;
    } else {
      const customer = { name: order.customerSnapshot.name, phone: orderPhone(order) ?? "" };
      if (!customer.phone) throw new HttpError(409, "This order has no phone number for a replacement order.", { code: "NO_PHONE" });
      const lines =
        data.resolution === "reship"
          ? approvedItems.map((a) => {
              const line = order.items.find((i) => i._id.equals(a.orderItemId))!;
              return { productId: line.productId.toString(), quantity: a.quantity, variantSelection: line.variantSelection.map((v) => ({ name: v.name, option: v.option })) };
            })
          : data.exchangeItems!;
      const { line1, line2, area, city, province, postalCode, landmark } = order.shippingAddress;
      // Build once to learn the new subtotal (prices come from the catalog), then fix the discount.
      const base = {
        customer,
        items: lines,
        shippingAddress: { line1, line2, area, city, province: (province || undefined) as CreateOrderInput["shippingAddress"]["province"], postalCode, landmark },
        shippingFee: 0,
        paymentMethod: "cod" as const,
        channel: order.channel,
        note: `${data.resolution === "reship" ? "Replacement" : "Exchange"} for ${order.orderNumber} (return request)`,
        customerNote: data.resolution === "reship" ? `Free replacement for order ${order.orderNumber}` : `Exchange for order ${order.orderNumber}`,
      };
      const subtotal = await previewSubtotal(sellerId, order, lines, session);
      const credit = data.resolution === "reship" ? subtotal : Math.min(subtotal, itemsVal);
      const replacement = await createOrder(sellerId, { ...base, discount: credit }, actor, { session });
      set.reshipOrderId = new Types.ObjectId(replacement.id);
      const difference = data.resolution === "reship" ? 0 : subtotal - itemsVal;
      set.priceDifference = difference;
      set.approvedAmount = 0;

      if (difference < 0) {
        const balance = await refundBalance(order, session);
        const amount = Math.min(-difference, balance.refundable);
        if (amount > 0) {
          await createRefund(
            sellerId,
            order._id,
            { amount, method: defaultRefundMethod(order, policy, req), reason: `Exchange price difference (${replacement.orderNumber})`, destination: refundDestination(req) },
            actor,
            { session, returnRequestId: req._id, source: "exchange_difference" }
          );
          set.approvedAmount = amount;
          pendingRefund = true;
        }
      }
      smsText =
        data.resolution === "reship"
          ? `Good news: a free replacement for order ${order.orderNumber} is being prepared (new order ${replacement.orderNumber}).`
          : `Your exchange for order ${order.orderNumber} is approved (new order ${replacement.orderNumber}${difference > 0 ? `, pay ${formatRs(difference)} on delivery` : difference < 0 ? `, ${formatRs(-difference)} will be refunded` : ""}).`;
    }

    if (requiresReturn && !instructions) {
      instructions =
        req.returnShippingPaidBy === "seller"
          ? "Please pack the item(s) with all tags and send them back. The seller pays the return delivery — wait for their call or message with the pickup details."
          : "Please pack the item(s) with all tags and send them back to the seller. Return delivery is paid by you. The seller will share the address.";
    }
    set.instructions = instructions;
    const status = partial ? "partially_approved" : "approved";
    // Nothing left to wait for (no item to return, no refund to pay) → done right away.
    const done = !requiresReturn && !pendingRefund;
    set.status = done ? "completed" : status;

    const note = `${data.resolution === "refund" ? `Refund ${formatRs(Number(set.approvedAmount))}` : data.resolution === "reship" ? "Free replacement" : "Exchange"}${requiresReturn ? ", item to come back" : ""}`;
    const pushes = pushStatus(actor, status, "return.approved", note);
    const res = await ReturnRequest.updateOne(
      { _id: req._id, status: req.status },
      { $set: set, $push: done ? { statusHistory: { $each: [pushes.statusHistory, { status: "completed", at: new Date(), by: toActorDoc(actor) }] }, auditLog: pushes.auditLog } : pushes },
      { session }
    );
    if (!res.modifiedCount) throw new HttpError(409, "This request was just changed. Refresh and try again.", { code: "INVALID_RETURN_STATUS" });

    // Whole delivered order coming back → order "return started".
    const fullReturn = order.items.every((line) => {
      const back = approvedItems.filter((a) => a.orderItemId.equals(line._id)).reduce((s, a) => s + a.quantity, 0);
      return back + (line.returnedQuantity ?? 0) >= line.quantity;
    });
    if (requiresReturn && fullReturn && order.status === "delivered") {
      await transitionOrder(sellerId, order._id.toString(), "return_initiated", actor, { session, note: "Customer return approved" });
    } else {
      await Order.updateOne({ _id: order._id }, { $push: { auditLog: audit(actor, "return.approved", undefined, note) } }, { session });
    }
    if (req.isDispute) await refreshDisputedFlag(sellerId, order._id, session);
    await recomputeRisk(sellerId, order.customerId, { session });
    return { order, smsText };
  }, options.session);

  await smsCustomer(sellerId, order, `${smsText} Details: ${appUrl()}${trackPath(order)}`);
  return getReturn(sellerId, id);
}

/** Subtotal the replacement order will have (same pricing rules as createOrder: current catalog price + variant modifiers). */
async function previewSubtotal(sellerId: Oid, order: IOrder, lines: { productId: string; quantity: number; variantSelection?: { name: string; option: string }[] }[], session: ClientSession): Promise<number> {
  const products = await Product.find({ _id: { $in: lines.map((l) => new Types.ObjectId(l.productId)) }, sellerId: oid(sellerId) }, null, { session }).lean();
  const byId = new Map(products.map((p) => [p._id.toString(), p]));
  let subtotal = 0;
  for (const l of lines) {
    const p = byId.get(l.productId);
    if (!p) continue; // createOrder reports missing products with field errors
    const kept = order.items.find((i) => i.productId.toString() === l.productId);
    subtotal += Math.max(0, unitPriceFor(p, l.variantSelection ?? kept?.variantSelection ?? [])) * l.quantity;
  }
  return subtotal;
}

// ---------------------------------------------------------------------------
// Reject / ask for info / escalate
// ---------------------------------------------------------------------------

export async function rejectReturn(sellerId: Oid, id: string, input: { reason: string }, actor: Actor): Promise<ReturnDetailDTO> {
  const data = rejectReturnSchema.parse(input);
  await connectDB();
  const order = await runInTransaction(async (session) => {
    const req = await loadRequest(sellerId, id, session);
    if (!REVIEWABLE.includes(req.status)) throw new HttpError(409, `This request is already ${req.status.replace(/_/g, " ")}.`, { code: "INVALID_RETURN_STATUS" });
    const set: Record<string, unknown> = { status: "rejected", rejectionReason: data.reason };
    if (req.escalation && !req.escalation.resolvedAt) set.escalation = { ...req.escalation, resolvedAt: new Date(), resolution: "Rejected by the seller" };
    const res = await ReturnRequest.updateOne({ _id: req._id, status: req.status }, { $set: set, $push: pushStatus(actor, "rejected", "return.rejected", data.reason) }, { session });
    if (!res.modifiedCount) throw new HttpError(409, "This request was just changed. Refresh and try again.", { code: "INVALID_RETURN_STATUS" });
    const order = await loadSellerOrder(sellerId, req.orderId, session);
    await Order.updateOne({ _id: order._id }, { $push: { auditLog: audit(actor, "return.rejected", undefined, data.reason) } }, { session });
    await refreshDisputedFlag(sellerId, order._id, session);
    await recomputeRisk(sellerId, order.customerId, { session });
    return order;
  });
  await smsCustomer(sellerId, order, `Your return request for order ${order.orderNumber} was not accepted: ${data.reason} Details: ${appUrl()}${trackPath(order)}`);
  return getReturn(sellerId, id);
}

export async function requestMoreInfo(sellerId: Oid, id: string, input: { question: string }, actor: Actor): Promise<ReturnDetailDTO> {
  const data = requestInfoSchema.parse(input);
  await connectDB();
  const req = await loadRequest(sellerId, id);
  if (!REVIEWABLE.includes(req.status)) throw new HttpError(409, `This request is already ${req.status.replace(/_/g, " ")}.`, { code: "INVALID_RETURN_STATUS" });
  await ReturnRequest.updateOne(
    { _id: req._id, status: req.status },
    { $set: { infoRequest: { question: data.question, askedAt: new Date(), answer: null, answeredAt: null, photos: [] } }, $push: { auditLog: audit(actor, "return.info_requested", undefined, data.question) } }
  );
  const order = await loadSellerOrder(sellerId, req.orderId);
  await smsCustomer(sellerId, order, `The seller has a question about your return for order ${order.orderNumber}. Please reply here: ${appUrl()}${trackPath(order)}`);
  return getReturn(sellerId, id);
}

/** Seller escalates a dispute to Karobar support (visible to admins). The seller can still approve/reject later. */
export async function escalateReturn(sellerId: Oid, id: string, input: { reason: string }, actor: Actor): Promise<ReturnDetailDTO> {
  const data = escalateSchema.parse(input);
  await connectDB();
  await runInTransaction(async (session) => {
    const req = await loadRequest(sellerId, id, session);
    if (CLOSED.includes(req.status)) throw new HttpError(409, "This request is closed.", { code: "INVALID_RETURN_STATUS" });
    if (req.status === "escalated") throw new HttpError(409, "Already with Karobar support.", { code: "ALREADY_ESCALATED" });
    await ReturnRequest.updateOne(
      { _id: req._id, status: req.status },
      { $set: { status: "escalated", escalation: { at: new Date(), reason: `Seller: ${data.reason}`, resolvedAt: null, resolution: null } }, $push: pushStatus(actor, "escalated", "return.escalated", data.reason) },
      { session }
    );
    await Order.updateOne({ _id: req.orderId }, { $set: { disputed: true }, $push: { auditLog: audit(actor, "return.escalated", undefined, data.reason) } }, { session });
  });
  return getReturn(sellerId, id);
}

// ---------------------------------------------------------------------------
// Item received
// ---------------------------------------------------------------------------

/**
 * The returned parcel reached the seller: restock the items (or write them off when damaged),
 * count them as returned on the order, move a fully returned order to `returned`, and record the
 * refund (pending) for refund requests. Exchanges / replacements complete here.
 */
export async function receiveReturn(sellerId: Oid, id: string, input: { action: "restock" | "write_off"; note?: string | null }, actor: Actor, options: ServiceOptions = {}): Promise<ReturnDetailDTO> {
  const data = receiveReturnSchema.parse(input);
  await connectDB();
  await runInTransaction(async (session) => {
    const req = await loadRequest(sellerId, id, session);
    if (!["approved", "partially_approved"].includes(req.status) || req.requiresReturn === false || req.receivedAt) {
      throw new HttpError(409, "This request isn't waiting for an item.", { code: "INVALID_RETURN_STATUS" });
    }
    const order = await loadSellerOrder(sellerId, req.orderId, session);
    const back = req.items
      .map((it) => ({ orderItemId: it.orderItemId, productId: it.productId, name: it.name, quantity: it.approvedQuantity ?? it.quantity }))
      .filter((it) => it.quantity > 0);

    // Returned quantities can't exceed what was delivered. Each unit is restocked exactly once:
    // only units the order still holds go back on the shelf — none when the order already gave
    // its stock back (e.g. the seller pressed "Parcel received back" on the order first).
    const restock: { productId: IOrder["items"][number]["productId"]; quantity: number }[] = [];
    const items = order.items.map((line) => {
      const qty = back.filter((b) => b.orderItemId.equals(line._id)).reduce((s, b) => s + b.quantity, 0);
      const returnedQuantity = Math.min(line.quantity, (line.returnedQuantity ?? 0) + qty);
      if (order.stockReserved) restock.push({ productId: line.productId, quantity: returnedQuantity - (line.returnedQuantity ?? 0) });
      return { ...line, returnedQuantity };
    });
    if (data.action === "restock") await releaseStock(sellerId, restock, { session });

    const allBack = items.every((l) => l.returnedQuantity >= l.quantity);
    const label = data.action === "restock" ? "Item received — back in stock" : "Item received — written off (damaged)";
    await Order.updateOne(
      { _id: order._id, sellerId: oid(sellerId) },
      {
        $set: { items, ...(allBack ? { stockReserved: false } : {}) },
        $push: { auditLog: audit(actor, "return.received", undefined, `${label}: ${back.map((b) => `${b.quantity}× ${b.name}`).join(", ")}${data.note ? ` — ${data.note}` : ""}`) },
      },
      { session }
    );
    // Stock was handled above (restock or write-off), so the transition must not release it again.
    if (allBack && order.status === "delivered") {
      await transitionOrder(sellerId, order._id.toString(), "return_initiated", actor, { session, note: "All items sent back by the customer" });
    }
    if (allBack && (order.status === "return_initiated" || order.status === "delivered")) {
      await transitionOrder(sellerId, order._id.toString(), "returned", actor, { session, note: label });
    }

    let pendingRefund = false;
    if (req.resolution === "refund" && (req.approvedAmount ?? 0) > 0) {
      const policy = await loadPolicy(sellerId, { session });
      await createRefund(
        sellerId,
        order._id,
        {
          amount: req.approvedAmount!,
          method: defaultRefundMethod(order, policy, req),
          reason: `Return received — ${RETURN_REASON_LABELS[req.reason]}`,
          items: back.map((b) => ({ orderItemId: b.orderItemId.toString(), quantity: b.quantity })),
          destination: refundDestination(req),
        },
        actor,
        { session, returnRequestId: req._id, source: "return" }
      );
      pendingRefund = true;
    }

    const res = await ReturnRequest.updateOne(
      { _id: req._id, status: req.status, receivedAt: null },
      { $set: { status: "received", receivedAt: options.now ?? new Date(), restockAction: data.action }, $push: pushStatus(actor, "received", "return.received", label) },
      { session }
    );
    if (!res.modifiedCount) throw new HttpError(409, "This request was just changed. Refresh and try again.", { code: "INVALID_RETURN_STATUS" });
    if (!pendingRefund) await settleReturnRequest(sellerId, req._id, actor, session);
    await recomputeRisk(sellerId, order.customerId, { session });
  }, options.session);
  return getReturn(sellerId, id);
}

// ---------------------------------------------------------------------------
// Order screen
// ---------------------------------------------------------------------------

export async function getOrderReturns(sellerId: Oid, orderId: string): Promise<OrderReturnsDTO> {
  await connectDB();
  const order = await loadSellerOrder(sellerId, orderId);
  const [requests, refunds, claims, balance, customer] = await Promise.all([
    ReturnRequest.find({ sellerId: oid(sellerId), orderId: order._id }, { auditLog: 0 }).sort({ createdAt: -1 }).lean<IReturnRequest[]>(),
    refundsForOrder(sellerId, order._id),
    Claim.find({ sellerId: oid(sellerId), orderId: order._id }).sort({ createdAt: -1 }).lean<IClaim[]>(),
    refundBalance(order),
    Customer.findOne({ _id: order.customerId, sellerId: oid(sellerId) }).lean(),
  ]);
  let risk = customer ? toRiskDTO(customer) : null;
  if (customer && !customer.riskUpdatedAt) risk = await recomputeRisk(sellerId, customer._id);
  const shipped = Boolean(order.pickedUpAt || order.shippedAt) || ["shipped", "delivered", "return_initiated", "returned"].includes(order.status);
  return {
    orderId: order._id.toString(),
    requests: requests.map((r) => toReturnSummary(r, order)),
    refunds,
    claims: claims.map((c) => toClaimDTO(c, order)),
    risk,
    refundable: balance.refundable,
    paid: balance.paid,
    markedFake: (customer?.fakeOrderIds ?? []).some((x) => x.equals(order._id)),
    trackUrl: trackPath(order),
    canPartialCancel: ["pending", "confirmed", "processing"].includes(order.status) && !order.pickedUpAt && !order.shipmentId && order.items.reduce((n, i) => n + i.quantity, 0) > 1,
    canReportCourierProblem: shipped && order.status !== "cancelled",
  };
}
