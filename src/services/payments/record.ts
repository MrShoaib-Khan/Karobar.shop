/**
 * The one place money is applied to an order. Proof approvals, gateway callbacks, "Mark as paid",
 * COD remittances — and later the AI agent or an admin — all go through `recordPayment`.
 */
import { Types, type ClientSession } from "mongoose";

import { courierName } from "@/constants/couriers";
import { PAYMENT_METHOD_LABELS, type PaymentMethod, type PaymentStatus } from "@/constants/payments";
import { conflict, badRequest, notFound, toObjectId } from "@/lib/api";
import { auditEntry, type Actor } from "@/lib/audit";
import { LedgerEntry } from "@/models/LedgerEntry";
import { Notification } from "@/models/Notification";
import { Order, type IOrder } from "@/models/Order";
import { Payment, type IPayment } from "@/models/Payment";
import { Shipment, type IShipment } from "@/models/Shipment";
import { formatRs } from "@/services/orders/format";
import type { RecordPaymentResultDTO } from "@/types/payments";

import { runInTransaction } from "../inventory/transaction";
import { addLedgerEntry, oid, toActorDoc } from "../ledger/entries";

import { dueOf, overpaidOf, toPaymentDTO } from "./serialize";

type Oid = Types.ObjectId | string;

export const PAYMENT_ERROR_CODES = {
  ALREADY_REVIEWED: "ALREADY_REVIEWED",
  INVALID_AMOUNT: "INVALID_AMOUNT",
} as const;

export interface RecordPaymentInput {
  /** Integer PKR actually received. */
  amount: number;
  method: PaymentMethod;
  /** Transaction id / slip number / note shown to the seller. */
  reference?: string | null;
  proofFileId?: Oid | null;
  /** "manual", "cash", "mock", "jazzcash", "stripe", "tcs"… (default "manual"). */
  provider?: string;
}

export interface RecordPaymentOptions {
  session?: ClientSession | null;
  /** Verify this existing Payment (a proof or a gateway attempt) instead of creating one. */
  paymentId?: Oid | null;
  /** The caller writes its own ledger entry (COD remittance). */
  skipLedger?: boolean;
  /** Notify the seller about a customer / system payment (default true). */
  notify?: boolean;
  /** Extra fields kept on the Payment (`raw`). */
  raw?: Record<string, unknown>;
  now?: Date;
}

/**
 * Order payment status after `amountPaid` changes: unpaid → partially_paid | paid. Refunded
 * orders keep their refund status (3C owns those transitions).
 */
export function nextPaymentStatus(current: PaymentStatus, amountPaid: number, total: number): PaymentStatus {
  if (current === "refunded" || current === "partially_refunded") return current;
  if (amountPaid >= total && amountPaid > 0) return "paid";
  if (amountPaid > 0) return "partially_paid";
  return "unpaid";
}

/**
 * Records money received for an order, atomically:
 * 1. creates (or verifies the given) Payment record,
 * 2. adds to `Order.amountPaid` and moves `paymentStatus` (partially_paid / paid; overpayments are
 *    kept and reported as `overpaidBy`),
 * 3. writes the ledger: `prepaid_received`, or `cod_received` for cash (settling the order's
 *    pending `cod_expected`), unless `skipLedger`.
 * Joins `options.session` when given. Throws 404 for another seller's order.
 */
export async function recordPayment(sellerId: Oid, orderId: Oid, input: RecordPaymentInput, actor: Actor, options: RecordPaymentOptions = {}): Promise<RecordPaymentResultDTO> {
  if (!Number.isInteger(input.amount) || input.amount < 1) {
    throw badRequest("Amount must be a whole number of rupees", { amount: ["Enter a whole number of rupees"] }, PAYMENT_ERROR_CODES.INVALID_AMOUNT);
  }
  return runInTransaction(async (session) => {
    const now = options.now ?? new Date();
    const id = typeof orderId === "string" ? toObjectId(orderId, "Order") : orderId;
    const order = await Order.findOne({ _id: id, sellerId: oid(sellerId) }, null, { session }).lean<IOrder>();
    if (!order) throw notFound("Order not found");
    const dueBefore = dueOf(order);
    const actorDoc = toActorDoc(actor);

    // 1. Payment record
    let payment: IPayment | null;
    if (options.paymentId) {
      payment = await Payment.findOneAndUpdate(
        { _id: oid(options.paymentId), sellerId: oid(sellerId), orderId: order._id, status: { $in: ["pending", "submitted"] } },
        {
          $set: {
            status: "verified",
            amount: input.amount,
            verifiedAt: now,
            verifiedBy: actorDoc,
            ...(options.raw ? { raw: options.raw } : {}),
          },
          $push: { auditLog: auditEntry(actorDoc, "payment.verified", { amount: { to: input.amount } }) },
        },
        { session, returnDocument: "after" }
      ).lean<IPayment>();
      if (!payment) throw conflict("This payment was already reviewed", PAYMENT_ERROR_CODES.ALREADY_REVIEWED);
    } else {
      const [doc] = await Payment.create(
        [
          {
            sellerId: oid(sellerId),
            orderId: order._id,
            customerId: order.customerId ?? null,
            method: input.method,
            provider: input.provider ?? "manual",
            amount: input.amount,
            expectedAmount: dueBefore,
            status: "verified",
            proof: input.reference || input.proofFileId ? { fileId: input.proofFileId ? oid(input.proofFileId) : null, reference: input.reference ?? null, uploadedAt: input.proofFileId ? now : null } : null,
            verifiedAt: now,
            verifiedBy: actorDoc,
            raw: options.raw,
            auditLog: [auditEntry(actorDoc, "payment.recorded", { amount: { to: input.amount } })],
          },
        ],
        { session }
      );
      payment = doc.toObject() as IPayment;
    }

    // 2. Order money + status
    const amountPaid = (order.amountPaid ?? 0) + input.amount;
    const paymentStatus = nextPaymentStatus(order.paymentStatus, amountPaid, order.total);
    const overpaidBy = Math.max(0, amountPaid - order.total);
    const methodLabel = input.provider === "cash" ? "cash" : PAYMENT_METHOD_LABELS[input.method];
    const note = [
      `${formatRs(input.amount)} received by ${methodLabel}${input.reference ? ` (ref ${input.reference})` : ""}`,
      overpaidBy > 0 ? `overpaid by ${formatRs(overpaidBy)}` : amountPaid < order.total ? `${formatRs(order.total - amountPaid)} still due` : null,
    ]
      .filter(Boolean)
      .join(" — ");
    const updated = await Order.updateOne(
      { _id: order._id, sellerId: order.sellerId, amountPaid: order.amountPaid ?? 0 },
      {
        $set: { amountPaid, paymentStatus },
        $push: {
          // The note carries the amounts in plain words (the activity list shows it as-is).
          auditLog: auditEntry(actorDoc, "payment.received", undefined, note),
        },
      },
      { session }
    );
    // Another payment landed between our read and write: let the transaction retry/abort.
    if (updated.matchedCount === 0) throw conflict("This order just changed. Please try again.", "ORDER_CHANGED");

    // 3. Ledger
    if (!options.skipLedger) {
      const isCash = input.method === "cod";
      await addLedgerEntry(
        sellerId,
        {
          type: isCash ? "cod_received" : "prepaid_received",
          direction: "credit",
          amount: input.amount,
          orderId: order._id,
          paymentId: payment._id,
          reference: input.reference ?? null,
          description: `${order.orderNumber}: ${methodLabel}`,
          occurredAt: now,
        },
        actor,
        { session }
      );
      if (isCash) {
        // The seller has the cash, so the courier no longer owes this order's COD.
        await LedgerEntry.updateMany(
          { sellerId: oid(sellerId), orderId: order._id, type: "cod_expected", status: "pending" },
          [{ $set: { status: "settled", settledAt: now, settledAmount: "$amount", metadata: { $mergeObjects: [{ $ifNull: ["$metadata", {}] }, { settledBy: "cash" }] } } }],
          { session, updatePipeline: true }
        );
      }
    }

    if ((actor.type === "customer" || actor.type === "system") && options.notify !== false) {
      await Notification.updateOne(
        { sellerId: oid(sellerId), dedupeKey: `payment_received:${payment._id.toString()}` },
        {
          $setOnInsert: {
            type: "payment_received",
            severity: "success",
            title: `${formatRs(input.amount)} received for ${order.orderNumber}`,
            body: note,
            link: `/dashboard/orders/${order._id.toString()}`,
            data: { orderId: order._id.toString(), paymentId: payment._id.toString() },
          },
        },
        { upsert: true, session }
      );
    }

    // Paid in advance after the courier was booked: the parcel still asks the rider to collect
    // the old amount — the customer would pay twice. Tell the seller what to change.
    if (input.method !== "cod" && order.shipmentId) {
      const parcel = await Shipment.findOne({ _id: order.shipmentId, sellerId: oid(sellerId), isActive: true }, { codAmount: 1, status: 1, courier: 1, trackingNumber: 1 }, { session }).lean<IShipment>();
      const stillDue = Math.max(0, order.total - amountPaid);
      if (parcel && (parcel.codAmount ?? 0) > stillDue && !["delivered", "returned", "cancelled", "lost"].includes(parcel.status)) {
        const courier = parcel.courier ? courierName(parcel.courier) : "the courier";
        const beforePickup = ["booked", "pickup_scheduled"].includes(parcel.status);
        await Notification.updateOne(
          { sellerId: oid(sellerId), dedupeKey: `payment:${payment._id.toString()}:parcel-cod` },
          {
            $setOnInsert: {
              type: "order_status",
              severity: "warning",
              title: `${order.orderNumber}: the rider will still collect ${formatRs(parcel.codAmount)}`,
              body: beforePickup
                ? `The customer has paid. Edit the parcel's cash to collect to ${formatRs(stillDue)} before pickup.`
                : `The customer has paid. Call ${courier} (tracking ${parcel.trackingNumber ?? "—"}) and ask them to collect ${formatRs(stillDue)}.`,
              link: `/dashboard/orders/${order._id.toString()}`,
              data: { orderId: order._id.toString(), shipmentId: parcel._id.toString(), codAmount: parcel.codAmount, due: stillDue },
            },
          },
          { upsert: true, session }
        );
      }
    }

    return {
      payment: toPaymentDTO(payment, { ...order, amountPaid, paymentStatus }),
      paymentStatus,
      amountPaid,
      due: dueOf({ total: order.total, amountPaid }),
      overpaidBy: overpaidOf({ total: order.total, amountPaid }),
    };
  }, options.session);
}

// ---------------------------------------------------------------------------
// Seller review of customer proofs
// ---------------------------------------------------------------------------

async function loadPayment(sellerId: Oid, paymentId: string, session?: ClientSession) {
  const payment = await Payment.findOne({ _id: toObjectId(paymentId, "Payment"), sellerId: oid(sellerId) }, null, { session }).lean<IPayment>();
  if (!payment) throw notFound("Payment not found");
  return payment;
}

/**
 * Approves a customer's proof for the amount actually received (default: what they entered).
 * Wrong amounts are fine: less → `partially_paid` with the rest still due; more → overpaid.
 */
export async function approvePayment(sellerId: Oid, paymentId: string, input: { amount?: number; note?: string | null }, actor: Actor, options: { session?: ClientSession | null } = {}): Promise<RecordPaymentResultDTO> {
  return runInTransaction(async (session) => {
    const payment = await loadPayment(sellerId, paymentId, session);
    if (payment.status !== "submitted") throw conflict("This payment was already reviewed", PAYMENT_ERROR_CODES.ALREADY_REVIEWED);
    const amount = input.amount ?? payment.claimedAmount ?? payment.amount;
    return recordPayment(
      sellerId,
      payment.orderId,
      { amount, method: payment.method, reference: payment.proof?.reference ?? input.note ?? null, provider: payment.provider },
      actor,
      { session, paymentId: payment._id }
    );
  }, options.session);
}

/** Rejects a proof (no money recorded); the customer sees the reason on the pay page. */
export async function rejectPayment(sellerId: Oid, paymentId: string, reason: string, actor: Actor) {
  return runInTransaction(async (session) => {
    const payment = await loadPayment(sellerId, paymentId, session);
    if (payment.status !== "submitted") throw conflict("This payment was already reviewed", PAYMENT_ERROR_CODES.ALREADY_REVIEWED);
    const actorDoc = toActorDoc(actor);
    const updated = await Payment.findOneAndUpdate(
      { _id: payment._id, status: "submitted" },
      {
        $set: { status: "rejected", rejectionReason: reason, verifiedAt: new Date(), verifiedBy: actorDoc },
        $push: { auditLog: auditEntry(actorDoc, "payment.rejected", undefined, reason) },
      },
      { session, returnDocument: "after" }
    ).lean<IPayment>();
    if (!updated) throw conflict("This payment was already reviewed", PAYMENT_ERROR_CODES.ALREADY_REVIEWED);
    const order = await Order.findOneAndUpdate(
      { _id: payment.orderId, sellerId: oid(sellerId) },
      { $push: { auditLog: auditEntry(actorDoc, "payment.proof_rejected", undefined, `${formatRs(payment.claimedAmount ?? payment.amount)} proof rejected: ${reason}`) } },
      { session, returnDocument: "after" }
    ).lean<IOrder>();
    return toPaymentDTO(updated, order);
  });
}
