import { allowedTransitions, isBeforePickup } from "@/constants/orders";
import type { IOrder } from "@/models/Order";
import type { IActor, IAddress, IAuditEntry } from "@/models/shared";
import type { ActorDTO, AddressDTO, AuditEntryDTO, OrderDTO, OrderSummaryDTO } from "@/types/order";

const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);

export function fileUrl(id: { toString(): string } | null | undefined): string | null {
  return id ? `/api/files/${id.toString()}` : null;
}

export function toActorDTO(actor: IActor | null | undefined): ActorDTO {
  return { type: actor?.type ?? "system", id: actor?.id ? actor.id.toString() : null, ...(actor?.name ? { name: actor.name } : {}) };
}

export function toAddressDTO(a: IAddress | null | undefined): AddressDTO {
  if (!a) return { line1: "", city: "" };
  const out: AddressDTO = { line1: a.line1, city: a.city };
  for (const key of ["label", "name", "phone", "line2", "area", "province", "postalCode", "landmark"] as const) {
    if (a[key]) out[key] = a[key] as string;
  }
  return out;
}

type OrderLike = Pick<IOrder, "_id" | "orderNumber" | "customerId" | "customerSnapshot" | "shippingAddress" | "items" | "total" | "channel" | "paymentMethod" | "paymentStatus" | "status" | "confirmBy" | "createdAt">;

export function toOrderSummary(o: OrderLike): OrderSummaryDTO {
  return {
    id: o._id.toString(),
    orderNumber: o.orderNumber,
    customer: { id: o.customerId.toString(), name: o.customerSnapshot?.name ?? "", phone: o.customerSnapshot?.phone ?? null },
    city: o.shippingAddress?.city ?? "",
    itemsCount: (o.items ?? []).reduce((n, i) => n + i.quantity, 0),
    total: o.total,
    channel: o.channel,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    status: o.status,
    confirmBy: iso(o.confirmBy),
    createdAt: iso(o.createdAt)!,
  };
}

export function toOrderDTO(o: IOrder): OrderDTO {
  const summary = toOrderSummary(o);
  return {
    id: summary.id,
    orderNumber: o.orderNumber,
    customer: {
      id: o.customerId.toString(),
      name: o.customerSnapshot?.name ?? "",
      phone: o.customerSnapshot?.phone ?? null,
      email: o.customerSnapshot?.email ?? null,
    },
    items: (o.items ?? []).map((i) => ({
      id: i._id.toString(),
      productId: i.productId.toString(),
      name: i.name,
      sku: i.sku ?? null,
      imageUrl: fileUrl(i.imageFileId),
      variantSelection: (i.variantSelection ?? []).map((v) => ({ name: v.name, option: v.option })),
      unitPrice: i.unitPrice,
      quantity: i.quantity,
      lineTotal: i.lineTotal,
    })),
    subtotal: o.subtotal,
    shippingFee: o.shippingFee ?? 0,
    discount: o.discount ?? 0,
    codFee: o.codFee ?? 0,
    total: o.total,
    currency: o.currency ?? "PKR",
    channel: o.channel,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    amountPaid: o.amountPaid ?? 0,
    amountRefunded: o.amountRefunded ?? 0,
    status: o.status,
    shippingAddress: toAddressDTO(o.shippingAddress),
    customerNote: o.customerNote ?? null,
    notes: (o.notes ?? []).map((n) => ({ id: n._id.toString(), text: n.text, at: iso(n.at)!, by: toActorDTO(n.by) })),
    statusHistory: (o.statusHistory ?? []).map((h) => ({ status: h.status, at: iso(h.at)!, by: toActorDTO(h.by), ...(h.note ? { note: h.note } : {}) })),
    shipmentId: o.shipmentId ? o.shipmentId.toString() : null,
    courier: o.courier ?? null,
    trackingNumber: o.trackingNumber ?? null,
    confirmBy: iso(o.confirmBy),
    confirmedAt: iso(o.confirmedAt),
    pickedUpAt: iso(o.pickedUpAt),
    shippedAt: iso(o.shippedAt),
    deliveredAt: iso(o.deliveredAt),
    cancelledAt: iso(o.cancelledAt),
    cancelReason: o.cancelReason ?? null,
    returnInitiatedAt: iso(o.returnInitiatedAt),
    returnedAt: iso(o.returnedAt),
    conversationId: o.conversationId ? o.conversationId.toString() : null,
    createdBy: toActorDTO(o.createdBy),
    createdAt: summary.createdAt,
    updatedAt: iso(o.updatedAt)!,
    allowedTransitions: [...allowedTransitions(o.status)],
    editable: isBeforePickup(o),
  };
}

export function toAuditDTO(entry: IAuditEntry): AuditEntryDTO {
  return {
    at: iso(entry.at)!,
    actor: toActorDTO(entry.actor),
    action: entry.action,
    ...(entry.changes ? { changes: entry.changes } : {}),
    ...(entry.note ? { note: entry.note } : {}),
  };
}
