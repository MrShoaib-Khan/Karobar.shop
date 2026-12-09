import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

export type BadgeTone = "gray" | "green" | "amber" | "red" | "blue" | "violet" | "teal" | "orange";

const tones: Record<BadgeTone, { pill: string; dot: string }> = {
  gray: { pill: "bg-slate-100 text-slate-700 ring-slate-200", dot: "bg-slate-400" },
  green: { pill: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500" },
  amber: { pill: "bg-amber-50 text-amber-800 ring-amber-200", dot: "bg-amber-500" },
  red: { pill: "bg-red-50 text-red-700 ring-red-200", dot: "bg-red-500" },
  blue: { pill: "bg-blue-50 text-blue-700 ring-blue-200", dot: "bg-blue-500" },
  violet: { pill: "bg-violet-50 text-violet-700 ring-violet-200", dot: "bg-violet-500" },
  teal: { pill: "bg-teal-50 text-teal-700 ring-teal-200", dot: "bg-teal-500" },
  orange: { pill: "bg-orange-50 text-orange-700 ring-orange-200", dot: "bg-orange-500" },
};

export function Badge({ tone = "gray", dot = false, className, children }: { tone?: BadgeTone; dot?: boolean; className?: string; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", tones[tone].pill, className)}>
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full", tones[tone].dot)} aria-hidden />}
      {children}
    </span>
  );
}

/**
 * Status → tone + plain-language label for every status in the app
 * (orders, payments, shipments, returns, refunds, products, channels, invoices, invites).
 * Unknown statuses fall back to gray with a humanized label.
 */
export const STATUS_STYLES: Record<string, { tone: BadgeTone; label: string }> = {
  // orders
  pending: { tone: "amber", label: "Pending" },
  confirmed: { tone: "blue", label: "Confirmed" },
  processing: { tone: "violet", label: "Processing" },
  shipped: { tone: "teal", label: "Shipped" },
  delivered: { tone: "green", label: "Delivered" },
  cancelled: { tone: "gray", label: "Cancelled" },
  return_initiated: { tone: "orange", label: "Return started" },
  returned: { tone: "red", label: "Returned" },
  // payments
  unpaid: { tone: "amber", label: "Unpaid" },
  partially_paid: { tone: "orange", label: "Partly paid" },
  paid: { tone: "green", label: "Paid" },
  partially_refunded: { tone: "orange", label: "Partly refunded" },
  refunded: { tone: "gray", label: "Refunded" },
  submitted: { tone: "blue", label: "Proof sent" },
  verified: { tone: "green", label: "Verified" },
  rejected: { tone: "red", label: "Rejected" },
  failed: { tone: "red", label: "Failed" },
  // shipments
  booked: { tone: "blue", label: "Booked" },
  pickup_scheduled: { tone: "blue", label: "Pickup scheduled" },
  picked_up: { tone: "teal", label: "Picked up" },
  in_transit: { tone: "teal", label: "In transit" },
  out_for_delivery: { tone: "violet", label: "Out for delivery" },
  failed_attempt: { tone: "orange", label: "Delivery failed" },
  ready_for_return: { tone: "orange", label: "Ready for return" },
  returning: { tone: "orange", label: "Returning" },
  lost: { tone: "red", label: "Lost" },
  // returns / refunds
  requested: { tone: "amber", label: "Requested" },
  approved: { tone: "green", label: "Approved" },
  partially_approved: { tone: "teal", label: "Partly approved" },
  received: { tone: "blue", label: "Received" },
  completed: { tone: "green", label: "Completed" },
  escalated: { tone: "red", label: "Escalated" },
  // products
  active: { tone: "green", label: "Active" },
  draft: { tone: "gray", label: "Draft" },
  out_of_stock: { tone: "red", label: "Out of stock" },
  low_stock: { tone: "amber", label: "Low stock" },
  // channels
  connected: { tone: "green", label: "Connected" },
  disconnected: { tone: "gray", label: "Not connected" },
  error: { tone: "red", label: "Needs attention" },
  // invoices / charges / invites
  issued: { tone: "blue", label: "Issued" },
  overdue: { tone: "red", label: "Overdue" },
  void: { tone: "gray", label: "Void" },
  waived: { tone: "gray", label: "Waived" },
  accepted: { tone: "green", label: "Accepted" },
  revoked: { tone: "gray", label: "Revoked" },
  expired: { tone: "gray", label: "Expired" },
  // conversations
  open: { tone: "green", label: "Open" },
  closed: { tone: "gray", label: "Closed" },
  handoff: { tone: "amber", label: "Needs reply" },
};

export function humanize(value: string): string {
  const s = value.replace(/[_-]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function StatusBadge({ status, label, className }: { status: string; label?: string; className?: string }) {
  const style = STATUS_STYLES[status] ?? { tone: "gray" as const, label: humanize(status) };
  return (
    <Badge tone={style.tone} dot className={className}>
      {label ?? style.label}
    </Badge>
  );
}
