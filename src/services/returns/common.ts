/** Small helpers shared by the returns, refunds, claims and risk services. */
import { Types, type ClientSession } from "mongoose";

import { notFound, toObjectId } from "@/lib/api";
import { auditEntry, type Actor, type AuditChange } from "@/lib/audit";
import { decryptMaybe } from "@/lib/crypto";
import { Order, type IOrder } from "@/models/Order";
import type { IActor } from "@/models/shared";

export type Oid = Types.ObjectId | string;
export const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);

export interface ServiceOptions {
  /** Join the caller's transaction instead of starting one. */
  session?: ClientSession | null;
  now?: Date;
}

export function toActorDoc(actor: Actor): IActor {
  const raw = actor.id?.toString();
  const id = raw && /^[0-9a-f]{24}$/i.test(raw) ? new Types.ObjectId(raw) : null;
  return { type: actor.type, id, ...(actor.name ? { name: actor.name } : {}) };
}

export function audit(actor: Actor, action: string, changes?: Record<string, AuditChange>, note?: string) {
  return auditEntry(toActorDoc(actor), action, changes, note);
}

export const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);

export function fileRef(id: { toString(): string }) {
  return { id: id.toString(), url: `/api/files/${id.toString()}` };
}

export async function loadSellerOrder(sellerId: Oid, orderId: Oid, session?: ClientSession | null): Promise<IOrder> {
  const id = typeof orderId === "string" ? toObjectId(orderId, "Order") : orderId;
  const order = await Order.findOne({ _id: id, sellerId: oid(sellerId) }, null, { session: session ?? undefined }).lean<IOrder>();
  if (!order) throw notFound("Order not found");
  return order;
}

/** The order's phone (E.164), decrypted when stored encrypted. */
export function orderPhone(order: Pick<IOrder, "customerSnapshot">): string | null {
  return decryptMaybe(order.customerSnapshot?.phone ?? null);
}

/**
 * What the customer has actually paid on this order: prepaid → `amountPaid`; COD → the order
 * total once the rider collected it (delivered), or whatever 3B recorded as paid.
 */
export function paidOnOrder(order: Pick<IOrder, "paymentMethod" | "amountPaid" | "total" | "deliveredAt">): number {
  if (order.paymentMethod === "cod") return Math.max(order.amountPaid ?? 0, order.deliveredAt ? order.total : 0);
  return order.amountPaid ?? 0;
}

/** Value of order lines (unit price × quantity) for the given item quantities. */
export function itemsValue(order: Pick<IOrder, "items">, items: { orderItemId: string | Types.ObjectId; quantity: number }[]): number {
  const byId = new Map(order.items.map((i) => [i._id.toString(), i]));
  return items.reduce((sum, it) => sum + (byId.get(it.orderItemId.toString())?.unitPrice ?? 0) * it.quantity, 0);
}

/** "ab****89" style masking for account numbers shown back to customers. */
export function maskTail(value: string, keep = 4): string {
  const clean = value.replace(/\s/g, "");
  if (clean.length <= keep) return clean;
  return `${"•".repeat(Math.min(6, clean.length - keep))}${clean.slice(-keep)}`;
}
