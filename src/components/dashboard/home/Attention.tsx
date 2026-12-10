import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  ChevronRight,
  Clock,
  MessageCircle,
  PackageMinus,
  Receipt,
  RotateCcw,
  Truck,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

import { Card, CardHeader, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AttentionItem, AttentionKind } from "@/services/analytics/home";
import { formatRs } from "@/services/orders/format";

const ICONS: Record<AttentionKind, LucideIcon> = {
  confirm: Clock,
  book: Truck,
  failed_delivery: AlertTriangle,
  payment_proofs: Receipt,
  returns: RotateCcw,
  chats: MessageCircle,
  low_stock: PackageMinus,
  cod_overdue: Banknote,
};

/** "What needs your attention today": one row per kind with a count and a link. */
export function AttentionCard({ items, loading }: { items?: AttentionItem[]; loading?: boolean }) {
  return (
    <Card>
      <CardHeader title="Needs your attention" description={items && items.length ? "Kaam jo aaj karna hai — tap to open." : undefined} />
      {loading && !items ? (
        <div className="space-y-3 p-4 sm:px-5">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : !items?.length ? (
        <div className="flex items-center gap-3 px-4 py-5 sm:px-5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 size={20} aria-hidden />
          </span>
          <div>
            <p className="font-semibold text-slate-900">You&apos;re all caught up</p>
            <p className="text-sm text-slate-500">No orders to confirm, parcels to book or chats waiting.</p>
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((item) => {
            const Icon = ICONS[item.kind];
            const urgent = item.urgency === "urgent";
            return (
              <li key={item.kind}>
                <Link href={item.href} className="flex min-h-14 items-center gap-3 px-4 py-3 transition hover:bg-slate-50 sm:px-5">
                  <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", urgent ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600")}>
                    <Icon size={19} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-900">{item.kind === "cod_overdue" && item.amount ? `${formatRs(item.amount)} COD overdue` : item.title}</span>
                    {item.hint && <span className={cn("block truncate text-xs", urgent ? "text-amber-700" : "text-slate-500")}>{item.hint}</span>}
                  </span>
                  {item.kind !== "cod_overdue" && (
                    <span className={cn("min-w-8 rounded-full px-2 py-0.5 text-center text-sm font-bold tabular-nums", urgent ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700")}>{item.count}</span>
                  )}
                  <ChevronRight size={18} className="shrink-0 text-slate-300" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
