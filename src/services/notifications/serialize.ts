/**
 * Normalises every stored notification — from `notify()` or from the older producers (orders,
 * stock alerts, shipping, payments, returns) — into one DTO with an icon, a safe in-app link and
 * a priority. Producers are not edited; anything they leave out is filled in here.
 */
import { NOTIFICATION_TYPES, type NotificationType } from "@/constants/users";
import type { INotification } from "@/models/Notification";

import { HIGH_PRIORITY_TYPES, TYPE_ICON, groupOf, type NotificationDTO, type Priority, type Severity } from "./types";

const OBJECT_ID = /^[a-f\d]{24}$/i;
const idOf = (data: Record<string, unknown> | null | undefined, key: string) => {
  const v = data?.[key];
  return typeof v === "string" && OBJECT_ID.test(v) ? v : null;
};

/** Only same-origin dashboard paths: no protocol, no `//host`, no backslashes or control characters. */
export function safeLink(link: unknown): string | null {
  if (typeof link !== "string") return null;
  const l = link.trim();
  if (!l.startsWith("/") || l.startsWith("//") || /[\\\s\u0000-\u001f]/.test(l)) return null;
  return l.length <= 500 ? l : null;
}

/** Where a notification should take the seller when the producer gave no (valid) link. */
export function fallbackLink(type: string, data?: Record<string, unknown> | null): string {
  const orderId = idOf(data, "orderId");
  const returnId = idOf(data, "returnRequestId");
  const productId = idOf(data, "productId");
  switch (type) {
    case "low_stock":
    case "out_of_stock":
      return productId ? `/dashboard/products?edit=${productId}` : "/dashboard/products?lowStock=1";
    case "return_requested":
      return returnId ? `/dashboard/returns/${returnId}` : "/dashboard/returns";
    case "refund_due":
      return "/dashboard/returns?tab=refunds";
    case "payment_proof":
      return "/dashboard/payments?tab=proofs";
    case "cod_overdue":
      return "/dashboard/payments?tab=cod";
    case "invoice":
      return "/dashboard/settings?tab=billing";
    case "handoff":
      return "/dashboard/inbox?filter=attention";
    case "channel_error":
      return "/dashboard/channels";
    case "courier_return":
    case "new_order":
    case "order_status":
    case "payment_received":
      return orderId ? `/dashboard/orders/${orderId}` : "/dashboard/orders";
    default:
      return orderId ? `/dashboard/orders/${orderId}` : "/dashboard/notifications";
  }
}

export function linkLabel(link: string): string {
  if (link.startsWith("/dashboard/orders/")) return "View order";
  if (link.startsWith("/dashboard/orders")) return "View orders";
  if (link.startsWith("/dashboard/returns")) return "Review return";
  if (link.startsWith("/dashboard/payments?tab=proofs")) return "Check screenshot";
  if (link.startsWith("/dashboard/payments")) return "Open payments";
  if (link.startsWith("/dashboard/products")) return "Update stock";
  if (link.startsWith("/dashboard/inbox")) return "Reply now";
  if (link.startsWith("/dashboard/shipping")) return "Open shipping";
  if (link.startsWith("/dashboard/channels")) return "Check channel";
  if (link.startsWith("/dashboard/settings?tab=billing")) return "View invoice";
  return "Open";
}

export function priorityOf(n: Pick<INotification, "type" | "severity"> & { priority?: Priority | null }): Priority {
  if (n.priority) return n.priority;
  if (HIGH_PRIORITY_TYPES.includes(n.type)) return "high";
  if (n.severity === "error") return "high";
  return "normal";
}

const SEVERITIES: readonly Severity[] = ["info", "success", "warning", "error"];

export function toNotificationDTO(n: Pick<INotification, "_id" | "type" | "title" | "createdAt"> & Partial<INotification>): NotificationDTO {
  const type: NotificationType = (NOTIFICATION_TYPES as readonly string[]).includes(n.type) ? n.type : "system";
  const link = safeLink(n.link) ?? fallbackLink(type, n.data);
  return {
    id: n._id.toString(),
    type,
    group: groupOf(type),
    icon: TYPE_ICON[type],
    severity: SEVERITIES.includes(n.severity as Severity) ? (n.severity as Severity) : "info",
    priority: priorityOf({ type, severity: n.severity ?? "info", priority: n.priority }),
    title: (n.title ?? "").trim() || "Update",
    body: n.body?.trim() || null,
    link,
    linkLabel: linkLabel(link),
    read: Boolean(n.readAt),
    createdAt: new Date(n.createdAt).toISOString(),
  };
}
