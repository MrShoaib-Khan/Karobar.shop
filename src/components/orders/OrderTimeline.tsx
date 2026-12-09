import { CheckCircle2, CircleDot, Package, PackageCheck, RotateCcw, ShoppingBag, Truck, XCircle, type LucideIcon } from "lucide-react";

import { ORDER_STATUS_LABELS, type OrderStatus } from "@/constants/orders";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/services/orders/format";
import type { OrderDTO } from "@/types/order";

import { actorLabel } from "./labels";

const ICONS: Record<OrderStatus, LucideIcon> = {
  pending: ShoppingBag,
  confirmed: CheckCircle2,
  processing: Package,
  shipped: Truck,
  delivered: PackageCheck,
  cancelled: XCircle,
  return_initiated: RotateCcw,
  returned: RotateCcw,
};

const STEP_TEXT: Partial<Record<OrderStatus, string>> = {
  pending: "Order placed",
  return_initiated: "Return started",
  returned: "Parcel received back",
};

const HAPPY_PATH: OrderStatus[] = ["pending", "confirmed", "processing", "shipped", "delivered"];

/** What happened (statusHistory) plus the steps still to come on the normal path. */
export default function OrderTimeline({ order }: { order: OrderDTO }) {
  const history = order.statusHistory;
  const offPath = history.some((h) => !HAPPY_PATH.includes(h.status));
  const reached = new Set(history.map((h) => h.status));
  const upcoming = offPath ? [] : HAPPY_PATH.filter((s) => !reached.has(s));

  return (
    <ol className="relative">
      {history.map((h, i) => {
        const Icon = ICONS[h.status];
        const last = i === history.length - 1 && upcoming.length === 0;
        const bad = h.status === "cancelled" || h.status === "returned" || h.status === "return_initiated";
        return (
          <li key={`${h.status}-${h.at}`} className="relative flex gap-3 pb-5 last:pb-0">
            {!last && <span className="absolute left-[17px] top-9 h-[calc(100%-2.25rem)] w-px bg-emerald-200" aria-hidden />}
            <span
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                bad ? "bg-orange-50 text-orange-600" : "bg-emerald-50 text-emerald-600"
              )}
            >
              <Icon size={18} aria-hidden />
            </span>
            <div className="min-w-0 pt-1">
              <p className="text-sm font-semibold text-slate-900">{STEP_TEXT[h.status] ?? ORDER_STATUS_LABELS[h.status]}</p>
              <p className="text-xs text-slate-500">
                {formatDateTime(h.at)} · {actorLabel(h.by)}
              </p>
              {h.note && <p className="mt-1 rounded-lg bg-slate-50 px-2.5 py-1.5 text-sm text-slate-600">{h.note}</p>}
            </div>
          </li>
        );
      })}
      {upcoming.map((s, i) => (
        <li key={s} className="relative flex gap-3 pb-5 last:pb-0">
          {i < upcoming.length - 1 && <span className="absolute left-[17px] top-9 h-[calc(100%-2.25rem)] w-px bg-slate-200" aria-hidden />}
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-dashed border-slate-300 text-slate-300">
            <CircleDot size={16} aria-hidden />
          </span>
          <p className="pt-2 text-sm font-medium text-slate-400">{ORDER_STATUS_LABELS[s]}</p>
        </li>
      ))}
    </ol>
  );
}
