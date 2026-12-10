/**
 * Customer data deletion (PLAN §4 "PII / data deletion"). A seller can erase one customer's
 * personal data on request. The customer record stays (so totals, risk history and reports still
 * add up) but everything that identifies the person is removed — on the customer and on every
 * copy made of it:
 *
 *   Customer       name → "Deleted customer"; phone, phone hash, email, channel handles,
 *                  addresses, notes and tags removed
 *   Orders         customer snapshot, shipping address (city kept), customer note, and the
 *                  customer/address values inside audit-log changes
 *   Shipments      destination address (city kept)
 *   Conversations  name, WhatsApp/Instagram handle, location pin, agent memory, preview;
 *                  messages: text, media (files deleted), location, template params
 *   Payments       sender name on proofs and raw gateway payloads
 *   Returns        customer description, answers, escalation text, refund account details
 *   Refunds        destination account details
 *   Notifications  bodies of notifications about these orders (they contain the name)
 *   OTP codes      pending codes for the phone number
 *
 * Amounts, statuses, dates, items and order numbers are kept for accounting. Everything runs in
 * one transaction and is recorded in `privacy_logs` plus an audit entry on each order.
 * Orders still in progress block the deletion (the courier and the seller still need the address).
 */
import { Schema, Types, type ClientSession } from "mongoose";

import type { OrderStatus } from "@/constants/orders";
import { HttpError, notFound, toObjectId } from "@/lib/api";
import { auditEntry, type Actor } from "@/lib/audit";
import { decryptMaybe } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { deleteFile } from "@/lib/storage";
import { Conversation } from "@/models/Conversation";
import { Customer } from "@/models/Customer";
import { Message } from "@/models/Message";
import { Notification } from "@/models/Notification";
import { Order, type IOrder } from "@/models/Order";
import { Otp } from "@/models/Otp";
import { Payment } from "@/models/Payment";
import { Refund } from "@/models/Refund";
import { ReturnRequest } from "@/models/ReturnRequest";
import { Shipment } from "@/models/Shipment";
import { actorSchema, defineModel, type IActor, type IAddress } from "@/models/shared";
import { runInTransaction } from "@/services/inventory/transaction";

import { DELETED_CUSTOMER_NAME, REMOVED_TEXT } from "./constants";

export { DELETED_CUSTOMER_NAME, REMOVED_TEXT };
/** Orders in these statuses must finish (or be cancelled) before the customer's data can go. */
export const IN_PROGRESS_STATUSES: OrderStatus[] = ["pending", "confirmed", "processing", "shipped", "return_initiated"];

export const PRIVACY_ERROR_CODES = { ORDERS_IN_PROGRESS: "ORDERS_IN_PROGRESS", ALREADY_DELETED: "ALREADY_DELETED" } as const;

// ---------------------------------------------------------------------------
// Log (one document per deletion; never contains the deleted data itself)
// ---------------------------------------------------------------------------

export interface IPrivacyLog {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  action: "customer.anonymized";
  customerId: Types.ObjectId;
  actor: IActor;
  counts: Record<string, number>;
  at: Date;
}

const privacyLogSchema = new Schema<IPrivacyLog>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, enum: ["customer.anonymized"], required: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customer", required: true },
    actor: { type: actorSchema, required: true },
    counts: { type: Schema.Types.Mixed, default: {} },
    at: { type: Date, default: Date.now },
  },
  { versionKey: false, collection: "privacy_logs" }
);
privacyLogSchema.index({ sellerId: 1, at: -1 });

export const PrivacyLog = defineModel<IPrivacyLog>("PrivacyLog", privacyLogSchema);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type Oid = Types.ObjectId | string;
const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);

function toActorDoc(actor: Actor): IActor {
  const raw = actor.id?.toString();
  const id = raw && /^[0-9a-f]{24}$/i.test(raw) ? new Types.ObjectId(raw) : null;
  return { type: actor.type, id, ...(actor.name ? { name: actor.name } : {}) };
}

/** Keeps only what isn't personal: city / province (reports, courier zones). */
export function anonymizedAddress(address: Partial<IAddress> | null | undefined): IAddress {
  return {
    line1: REMOVED_TEXT,
    city: address?.city || "—",
    ...(address?.cityId ? { cityId: address.cityId } : {}),
    ...(address?.province ? { province: address.province } : {}),
  };
}

/** Audit-log change keys that carry customer data (see `updateOrder`). */
const PII_CHANGE_KEYS = ["customer", "address", "customerNote", "customerSnapshot", "shippingAddress", "phone", "name", "email"];

function scrubAuditLog(log: IOrder["auditLog"]): IOrder["auditLog"] {
  return (log ?? []).map((entry) => {
    if (!entry.changes) return entry;
    const changes: NonNullable<typeof entry.changes> = { ...entry.changes };
    for (const key of PII_CHANGE_KEYS) if (key in changes) changes[key] = { from: REMOVED_TEXT, to: REMOVED_TEXT };
    return { ...entry, changes };
  });
}

export interface AnonymizeResult {
  customerId: string;
  orders: number;
  shipments: number;
  conversations: number;
  messages: number;
  payments: number;
  returns: number;
  refunds: number;
  notifications: number;
  files: number;
}

// ---------------------------------------------------------------------------
// Customer anonymisation
// ---------------------------------------------------------------------------

/**
 * Erases one customer's personal data for `sellerId` (other sellers' data is never touched — every
 * query is scoped by `sellerId`). 404 when the customer isn't this seller's; 409 ALREADY_DELETED
 * when done before; 409 ORDERS_IN_PROGRESS while an order is still open.
 */
export async function anonymizeCustomer(sellerId: Oid, customerId: string, actor: Actor, options: { session?: ClientSession | null; now?: Date } = {}): Promise<AnonymizeResult> {
  await connectDB();
  const sid = oid(sellerId);
  const cid = toObjectId(customerId, "Customer");
  const now = options.now ?? new Date();

  const { result, fileIds } = await runInTransaction(async (session) => {
    const customer = await Customer.findOne({ _id: cid, sellerId: sid }, null, { session }).lean();
    if (!customer) throw notFound("Customer not found");
    if (customer.anonymizedAt) throw new HttpError(409, "This customer's data was already deleted", { code: PRIVACY_ERROR_CODES.ALREADY_DELETED });

    const open = await Order.countDocuments({ sellerId: sid, customerId: cid, status: { $in: IN_PROGRESS_STATUSES } }, { session });
    if (open > 0) {
      throw new HttpError(409, `This customer has ${open === 1 ? "an order" : `${open} orders`} in progress. Deliver or cancel ${open === 1 ? "it" : "them"} first, then delete their data.`, {
        code: PRIVACY_ERROR_CODES.ORDERS_IN_PROGRESS,
      });
    }

    const phone = decryptMaybe(customer.phone ?? null);
    const orders = await Order.find({ sellerId: sid, customerId: cid }, { _id: 1, auditLog: 1, shippingAddress: 1, conversationId: 1 }, { session }).lean<IOrder[]>();
    const orderIds = orders.map((o) => o._id);
    const by = toActorDoc(actor);

    // Customer
    await Customer.updateOne(
      { _id: cid, sellerId: sid },
      {
        $set: { name: DELETED_CUSTOMER_NAME, phone: null, phoneHash: null, email: null, channelHandles: [], addresses: [], tags: [], anonymizedAt: now },
        $unset: { notes: 1 },
      },
      { session }
    );

    // Orders: one write per order (each keeps its own city and a scrubbed audit log).
    if (orders.length) {
      await Order.bulkWrite(
        orders.map((o) => ({
          updateOne: {
            filter: { _id: o._id, sellerId: sid },
            update: {
              $set: {
                customerSnapshot: { name: DELETED_CUSTOMER_NAME, phone: null, email: null },
                shippingAddress: anonymizedAddress(o.shippingAddress),
                auditLog: [...scrubAuditLog(o.auditLog), auditEntry(by, "customer.anonymized", undefined, "Customer data deleted on request")],
              },
              $unset: { customerNote: 1 },
            },
          },
        })),
        { session }
      );
    }

    // Shipments
    const shipments = await Shipment.find({ sellerId: sid, orderId: { $in: orderIds } }, { _id: 1, destination: 1 }, { session }).lean();
    if (shipments.length) {
      await Shipment.bulkWrite(
        shipments.map((s) => ({ updateOne: { filter: { _id: s._id, sellerId: sid }, update: { $set: { destination: anonymizedAddress(s.destination) } } } })),
        { session }
      );
    }

    // Conversations + messages
    const convoIds = orders.flatMap((o) => (o.conversationId ? [o.conversationId] : []));
    const conversations = await Conversation.find({ sellerId: sid, $or: [{ customerId: cid }, { _id: { $in: convoIds } }] }, { _id: 1 }, { session }).lean();
    const cids = conversations.map((c) => c._id);
    const media = await Message.find({ sellerId: sid, conversationId: { $in: cids }, "media.fileId": { $ne: null } }, { "media.fileId": 1 }, { session }).lean();
    const fileIds = media.flatMap((m) => (m.media?.fileId ? [m.media.fileId] : []));
    let messages = 0;
    if (cids.length) {
      await Conversation.bulkWrite(
        cids.map((id) => ({
          updateOne: {
            filter: { _id: id, sellerId: sid },
            // The handle is unique per seller + channel; a fresh one keeps the index happy and means a
            // new message from this person starts a brand-new conversation.
            update: { $set: { customerHandle: `deleted:${id.toString()}`, customerName: DELETED_CUSTOMER_NAME, addressHint: null, agentState: null, lastMessagePreview: null, status: "closed", handoff: false } },
          },
        })),
        { session }
      );
      const res = await Message.updateMany(
        { sellerId: sid, conversationId: { $in: cids } },
        { $set: { text: REMOVED_TEXT, media: null, location: null, agentMeta: null } },
        { session }
      );
      messages = res.modifiedCount;
      await Message.updateMany({ sellerId: sid, conversationId: { $in: cids }, template: { $ne: null } }, { $set: { "template.params": [] } }, { session });
    }

    // Money records: keep amounts/statuses, drop who/where.
    // (Dotted paths only where the parent exists: `$set: { "a.b" }` fails when `a` is null.)
    const payments = await Payment.updateMany({ sellerId: sid, orderId: { $in: orderIds } }, { $set: { raw: null } }, { session });
    await Payment.updateMany({ sellerId: sid, orderId: { $in: orderIds }, proof: { $ne: null } }, { $set: { "proof.senderName": null } }, { session });
    const returnFilter = { sellerId: sid, $or: [{ customerId: cid }, { orderId: { $in: orderIds } }] };
    const returns = await ReturnRequest.updateMany(returnFilter, { $set: { refundAccount: null }, $unset: { description: 1 } }, { session });
    await ReturnRequest.updateMany({ ...returnFilter, infoRequest: { $ne: null } }, { $set: { "infoRequest.answer": null } }, { session });
    await ReturnRequest.updateMany({ ...returnFilter, escalation: { $ne: null } }, { $set: { "escalation.reason": REMOVED_TEXT } }, { session });
    const refunds = await Refund.updateMany({ sellerId: sid, $or: [{ customerId: cid }, { orderId: { $in: orderIds } }] }, { $set: { destination: null } }, { session });
    const notifications = await Notification.updateMany(
      { sellerId: sid, "data.orderId": { $in: orderIds.map((id) => id.toString()) } },
      { $set: { body: "Customer data deleted" } },
      { session }
    );
    if (phone) await Otp.deleteMany({ phone }, { session });

    const result: AnonymizeResult = {
      customerId: cid.toString(),
      orders: orders.length,
      shipments: shipments.length,
      conversations: cids.length,
      messages,
      payments: payments.modifiedCount,
      returns: returns.modifiedCount,
      refunds: refunds.modifiedCount,
      notifications: notifications.modifiedCount,
      files: fileIds.length,
    };
    const { customerId: _ignored, ...counts } = result; // eslint-disable-line @typescript-eslint/no-unused-vars
    await PrivacyLog.create([{ sellerId: sid, action: "customer.anonymized", customerId: cid, actor: by, counts, at: now }], { session });
    return { result, fileIds };
  }, options.session);

  // GridFS deletes can't join the transaction; a failure leaves an orphaned file, never PII in a record.
  for (const id of fileIds) {
    try {
      await deleteFile(id);
    } catch (error) {
      console.error("[privacy] could not delete a message file:", error instanceof Error ? error.message : error);
    }
  }
  return result;
}

/** Deletion history for a seller (no personal data in it). */
export async function listPrivacyLog(sellerId: Oid, limit = 50) {
  await connectDB();
  const rows = await PrivacyLog.find({ sellerId: oid(sellerId) }).sort({ at: -1 }).limit(limit).lean();
  return rows.map((r) => ({ id: r._id.toString(), action: r.action, customerId: r.customerId.toString(), actor: r.actor, counts: r.counts, at: r.at.toISOString() }));
}
