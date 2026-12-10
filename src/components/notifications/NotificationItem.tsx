"use client";

import {
  AlertTriangle,
  Banknote,
  Bell,
  FileText,
  MessageCircle,
  Package,
  PackageMinus,
  PackageX,
  Receipt,
  RotateCcw,
  ShoppingBag,
  Truck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/cn";
import type { NotificationDTO, NotificationIcon, Severity } from "@/services/notifications/types";

export const ICONS: Record<NotificationIcon, LucideIcon> = {
  order: ShoppingBag,
  parcel: Package,
  truck: Truck,
  stock_low: PackageMinus,
  stock_out: PackageX,
  return: RotateCcw,
  money: Banknote,
  receipt: Receipt,
  wallet: Wallet,
  chat: MessageCircle,
  alert: AlertTriangle,
  invoice: FileText,
  bell: Bell,
};

const TONES: Record<Severity, string> = {
  success: "bg-emerald-50 text-emerald-600",
  info: "bg-blue-50 text-blue-600",
  warning: "bg-amber-50 text-amber-600",
  error: "bg-red-50 text-red-600",
};

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} day${d === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Karachi" });
}

/** One notification row: icon tile, title, body, time and an unread dot. The whole row is the link. */
export function NotificationItem({ n, onOpen, compact, now }: { n: NotificationDTO; onOpen: (n: NotificationDTO) => void; compact?: boolean; now: number }) {
  const Icon = ICONS[n.icon] ?? Bell;
  return (
    <Link
      href={n.link}
      onClick={() => onOpen(n)}
      className={cn("group flex gap-3 px-4 py-3 transition hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none", !n.read && "bg-emerald-50/40")}
    >
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", TONES[n.severity])}>
        <Icon size={18} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm leading-5", n.read ? "font-medium text-slate-700" : "font-bold text-slate-900", compact && "line-clamp-2")}>{n.title}</span>
        {n.body && <span className={cn("mt-0.5 block text-xs leading-4 text-slate-500", compact ? "line-clamp-1" : "line-clamp-2")}>{n.body}</span>}
        <span className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
          <span>{timeAgo(n.createdAt, now)}</span>
          {!n.read && (n.severity === "warning" || n.severity === "error") && <span className="rounded-full bg-amber-100 px-1.5 py-px font-bold text-amber-800">Action needed</span>}
          {!compact && <span className="font-semibold text-emerald-700 group-hover:underline">{n.linkLabel}</span>}
        </span>
      </span>
      {!n.read && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" aria-label="Unread" />}
    </Link>
  );
}
