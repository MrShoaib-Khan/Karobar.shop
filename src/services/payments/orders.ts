/** Seller-side payment views: the proofs queue, an order's payments and its pay link. */
import type { Types } from "mongoose";

import { notFound, paginated, toObjectId } from "@/lib/api";
import type { Actor } from "@/lib/audit";
import { connectDB } from "@/lib/db";
import { appBaseUrl } from "@/lib/payments";
import { courierName } from "@/constants/couriers";
import { LedgerEntry, type ILedgerEntry } from "@/models/LedgerEntry";
import { Order, type IOrder } from "@/models/Order";
import { Payment, type IPayment } from "@/models/Payment";
import { User } from "@/models/User";
import { formatRs } from "@/services/orders/format";
import type { OrderPaymentsDTO, PaymentListDTO, RecordPaymentResultDTO } from "@/types/payments";
import { paymentListQuerySchema, type MarkPaidInput } from "@/validators/payments";

import { codDueAt, oid, outstandingOf } from "../ledger/entries";

import { recordPayment } from "./record";
import { dueOf, overpaidOf, toPaymentDTO } from "./serialize";

type Oid = Types.ObjectId | string;

/** Payments list (the proofs queue is `status=submitted`), newest first, with order money. */
export async function listPayments(sellerId: Oid, query: Record<string, unknown> = {}): Promise<PaymentListDTO> {
  await connectDB();
  const q = paymentListQuerySchema.parse(query);
  const filter: Record<string, unknown> = { sellerId: oid(sellerId) };
  if (q.status) filter.status = q.status;
  if (q.method) filter.method = q.method;
  if (q.orderId) filter.orderId = oid(q.orderId);
  const [rows, total, submitted] = await Promise.all([
    Payment.find(filter)
      .sort({ createdAt: q.status === "submitted" ? 1 : -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean<IPayment[]>(),
    Payment.countDocuments(filter),
    Payment.countDocuments({ sellerId: oid(sellerId), status: "submitted" }),
  ]);
  const orders = await Order.find({ _id: { $in: rows.map((r) => r.orderId) }, sellerId: oid(sellerId) }, { orderNumber: 1, customerSnapshot: 1, total: 1, amountPaid: 1, paymentStatus: 1 }).lean<IOrder[]>();
  const byId = new Map(orders.map((o) => [o._id.toString(), o]));
  return { ...paginated(rows.map((r) => toPaymentDTO(r, byId.get(r.orderId.toString()))), total, q), counts: { submitted } };
}

/** Message templates the seller can send on WhatsApp (English with Roman-Urdu greetings). */
export function paymentMessages(order: Pick<IOrder, "orderNumber" | "customerSnapshot" | "total" | "amountPaid">, shopName: string, payUrl: string) {
  const name = (order.customerSnapshot?.name ?? "").trim().split(/\s+/)[0] || "there";
  const due = dueOf(order);
  const share = `Assalam o Alaikum ${name}! Your order ${order.orderNumber} from ${shopName} is Rs ${order.total.toLocaleString("en-US")}. You can pay here: ${payUrl}`;
  const requestRemaining =
    (order.amountPaid ?? 0) > 0 && due > 0
      ? `Assalam o Alaikum ${name}, shukriya! We received ${formatRs(order.amountPaid)} for order ${order.orderNumber}. ${formatRs(due)} is still remaining — please send it here: ${payUrl}`
      : null;
  return { share, requestRemaining };
}

export async function getOrderPayments(sellerId: Oid, orderId: string, origin?: string | null): Promise<OrderPaymentsDTO> {
  await connectDB();
  const order = await Order.findOne({ _id: toObjectId(orderId, "Order"), sellerId: oid(sellerId) }).lean<IOrder>();
  if (!order) throw notFound("Order not found");
  const [payments, seller, codEntry] = await Promise.all([
    Payment.find({ sellerId: oid(sellerId), orderId: order._id }).sort({ createdAt: -1 }).limit(50).lean<IPayment[]>(),
    User.findById(order.sellerId, { businessName: 1 }).lean(),
    LedgerEntry.findOne({ sellerId: oid(sellerId), orderId: order._id, type: "cod_expected", status: { $ne: "cancelled" } }).sort({ occurredAt: -1 }).lean<ILedgerEntry>(),
  ]);
  const codDue = codEntry ? codDueAt(codEntry) : null;
  const outstanding = codEntry ? outstandingOf(codEntry) : 0;
  const payUrl = `${appBaseUrl(origin)}/pay/${order.publicToken}`;
  return {
    orderId: order._id.toString(),
    orderNumber: order.orderNumber,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    total: order.total,
    amountPaid: order.amountPaid ?? 0,
    amountRefunded: order.amountRefunded ?? 0,
    due: dueOf(order),
    overpaidBy: overpaidOf(order),
    payments: payments.map((p) => toPaymentDTO(p, order)),
    payUrl,
    messages: paymentMessages(order, seller?.businessName || "our shop", payUrl),
    courierCash: codEntry
      ? {
          courierName: codEntry.courier ? courierName(codEntry.courier) : "Courier",
          amount: codEntry.amount,
          outstanding,
          dueAt: codDue ? codDue.toISOString() : null,
          overdue: outstanding > 0 && codDue !== null && codDue.getTime() < Date.now(),
        }
      : null,
  };
}

/** "Mark as paid" from the order screen: cash in hand (`cash`) or a transfer the seller already checked. */
export async function markOrderPaid(sellerId: Oid, orderId: string, input: MarkPaidInput, actor: Actor): Promise<RecordPaymentResultDTO> {
  const method = input.method === "cash" ? "cod" : input.method;
  return recordPayment(sellerId, orderId, { amount: input.amount, method, reference: input.reference ?? null, provider: input.method === "cash" ? "cash" : "manual" }, actor);
}

