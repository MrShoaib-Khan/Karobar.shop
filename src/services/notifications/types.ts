/**
 * Notification groups, defaults and DTOs. Pure and client-safe (the bell, the notifications page
 * and the settings section import this).
 */
import type { NotificationType } from "@/constants/users";

export const NOTIFICATION_GROUPS = ["orders", "deliveries", "payments", "payment_proofs", "returns", "stock", "chats", "money", "system"] as const;
export type NotificationGroup = (typeof NOTIFICATION_GROUPS)[number];

export interface GroupInfo {
  label: string;
  description: string;
  types: NotificationType[];
  /** Email is on by default for the important, time-sensitive groups. */
  defaultEmail: boolean;
}

export const GROUP_INFO: Record<NotificationGroup, GroupInfo> = {
  orders: { label: "New orders", description: "Every new order from any channel.", types: ["new_order"], defaultEmail: true },
  deliveries: { label: "Failed deliveries", description: "Refused, lost or returning parcels.", types: ["courier_return", "order_status"], defaultEmail: true },
  payments: { label: "Payments received", description: "Money that reached you online.", types: ["payment_received"], defaultEmail: true },
  payment_proofs: { label: "Payment screenshots", description: "Customers who sent a bank or wallet screenshot.", types: ["payment_proof"], defaultEmail: false },
  returns: { label: "Returns & disputes", description: "Return requests, refunds to send, replies and escalations.", types: ["return_requested", "refund_due"], defaultEmail: false },
  stock: { label: "Stock alerts", description: "Products running low or sold out.", types: ["low_stock", "out_of_stock"], defaultEmail: false },
  chats: { label: "Chats needing you", description: "The AI handed a customer to you.", types: ["handoff"], defaultEmail: false },
  money: { label: "COD & billing", description: "Late courier payments and Karobar invoices.", types: ["cod_overdue", "invoice"], defaultEmail: false },
  system: { label: "Channels & system", description: "WhatsApp/Instagram problems and Karobar news.", types: ["channel_error", "system"], defaultEmail: false },
};

export function groupOf(type: string): NotificationGroup {
  return NOTIFICATION_GROUPS.find((g) => (GROUP_INFO[g].types as string[]).includes(type)) ?? "system";
}

/** Types that are high priority when the producer didn't say (bell emphasis + default emails). */
export const HIGH_PRIORITY_TYPES: readonly string[] = ["new_order", "courier_return", "payment_received", "channel_error"];

export type Priority = "low" | "normal" | "high";
export type Severity = "info" | "success" | "warning" | "error";

/** Icon name for the client (mapped to lucide icons in components/notifications). */
export type NotificationIcon = "order" | "parcel" | "truck" | "stock_low" | "stock_out" | "return" | "money" | "receipt" | "wallet" | "chat" | "alert" | "invoice" | "bell";

export const TYPE_ICON: Record<NotificationType, NotificationIcon> = {
  new_order: "order",
  order_status: "parcel",
  low_stock: "stock_low",
  out_of_stock: "stock_out",
  return_requested: "return",
  refund_due: "money",
  courier_return: "truck",
  cod_overdue: "money",
  payment_proof: "receipt",
  payment_received: "wallet",
  handoff: "chat",
  channel_error: "alert",
  invoice: "invoice",
  system: "bell",
};

export interface NotificationDTO {
  id: string;
  type: NotificationType;
  group: NotificationGroup;
  icon: NotificationIcon;
  severity: Severity;
  priority: Priority;
  title: string;
  body: string | null;
  /** Always an in-app path (never an external URL). */
  link: string;
  /** Short label for the link, e.g. "View order". */
  linkLabel: string;
  read: boolean;
  createdAt: string;
}

export interface NotificationListDTO {
  items: NotificationDTO[];
  total: number;
  page: number;
  limit: number;
  unread: number;
}

export interface NotificationPrefsDTO {
  /** In-app notifications are always on. */
  email: Record<NotificationGroup, boolean>;
  dailyDigest: boolean;
  /** Where emails go (null = the account has no email address yet). */
  emailAddress: string | null;
}

export function defaultEmailPrefs(): Record<NotificationGroup, boolean> {
  return Object.fromEntries(NOTIFICATION_GROUPS.map((g) => [g, GROUP_INFO[g].defaultEmail])) as Record<NotificationGroup, boolean>;
}
