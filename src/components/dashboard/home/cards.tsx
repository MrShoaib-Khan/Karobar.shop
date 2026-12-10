"use client";

import { ArrowRight, Bot, Calculator, Check, ChartNoAxesCombined, MessageCircle, Package, Plus, ShoppingBag } from "lucide-react";
import Link from "next/link";

import { TrendChart, TrendLegend, canCompare } from "@/components/analytics/charts";
import { num, rsShort } from "@/components/analytics/format";
import { MetricCard } from "@/components/analytics/MetricCard";
import { Thumb } from "@/components/orders/bits";
import { ButtonLink, Card, CardHeader, EmptyState, Skeleton, StatusBadge } from "@/components/ui";
import { ORDER_CHANNEL_LABELS } from "@/constants/channels";
import { cn } from "@/lib/cn";
import type { HomeDTO, HomeRange, SetupStep } from "@/services/analytics/home";
import { formatDateTime, formatRs } from "@/services/orders/format";

const PREV_WORD: Record<HomeRange, string> = { today: "yesterday", "7d": "previous 7 days", "30d": "previous 30 days" };

export function HomeStats({ data, range, loading }: { data?: HomeDTO; range: HomeRange; loading?: boolean }) {
  const s = data?.stats;
  const spark = (f: (p: HomeDTO["series"][number]) => number) => data?.series.map(f);
  const prev = (v: string) => `${v} ${PREV_WORD[range]}`;
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <MetricCard
        label="Orders value"
        value={s ? formatRs(s.ordersValue.value) : "—"}
        metric={s?.ordersValue}
        previous={s && prev(rsShort(s.ordersValue.previous))}
        spark={spark((p) => p.ordersValue)}
        loading={loading && !s}
      />
      <MetricCard
        label="Delivered sales"
        value={s ? formatRs(s.deliveredSales.value) : "—"}
        metric={s?.deliveredSales}
        previous={s && prev(rsShort(s.deliveredSales.previous))}
        spark={spark((p) => p.deliveredSales)}
        loading={loading && !s}
      />
      <MetricCard label="Orders" value={s ? num(s.orders.value) : "—"} metric={s?.orders} previous={s && prev(num(s.orders.previous))} spark={spark((p) => p.orders)} loading={loading && !s} />
      <MetricCard label="Average order" value={s ? formatRs(s.aov.value) : "—"} metric={s?.aov} previous={s && prev(rsShort(s.aov.previous))} spark={spark((p) => p.aov)} loading={loading && !s} />
    </div>
  );
}

export function SalesCard({ data, range }: { data?: HomeDTO; range: HomeRange }) {
  const points = data?.series.map((p) => ({ label: p.label, current: p.ordersValue, previous: p.prevOrdersValue })) ?? [];
  const currentLabel = range === "today" ? "Today" : "This period";
  const previousLabel = range === "today" ? "Yesterday" : "Previous period";
  return (
    <Card>
      <CardHeader
        title="Sales"
        description="Value of orders placed (cancelled not counted)"
        action={
          <Link href={`/dashboard/reports?range=${range}`} className="flex min-h-9 items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800">
            Full report <ArrowRight size={15} aria-hidden />
          </Link>
        }
      />
      <div className="px-2 pb-3 pt-3 sm:px-4">
        {data ? <TrendChart data={points} currentLabel={currentLabel} previousLabel={previousLabel} height={220} /> : <Skeleton className="mx-2 h-[220px]" />}
        <div className="px-2 pt-2">
          <TrendLegend currentLabel={currentLabel} previousLabel={canCompare(points) ? previousLabel : undefined} />
        </div>
      </div>
    </Card>
  );
}

export function RecentOrdersCard({ data }: { data?: HomeDTO }) {
  return (
    <Card className="flex flex-col">
      <CardHeader
        title="Recent orders"
        action={
          <Link href="/dashboard/orders" className="flex min-h-9 items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800">
            All orders <ArrowRight size={15} aria-hidden />
          </Link>
        }
      />
      {!data ? (
        <div className="space-y-3 p-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : data.recentOrders.length === 0 ? (
        <EmptyState icon={ShoppingBag} title="No orders yet" description="New orders from WhatsApp, Instagram or by hand show up here." className="py-8" />
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.recentOrders.map((o) => (
            <li key={o.id}>
              <Link href={`/dashboard/orders/${o.id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-slate-50 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <span className="truncate">{o.customerName}</span>
                    {o.byAgent && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold text-violet-700">
                        <Bot size={11} aria-hidden /> AI
                      </span>
                    )}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {o.orderNumber} · {ORDER_CHANNEL_LABELS[o.channel]} · {formatDateTime(o.createdAt)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-sm font-bold tabular-nums text-slate-900">{formatRs(o.total)}</span>
                  <StatusBadge status={o.status} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function TopProductsCard({ data, range }: { data?: HomeDTO; range: HomeRange }) {
  const max = Math.max(1, ...(data?.topProducts.map((p) => p.revenue) ?? [1]));
  return (
    <Card className="flex flex-col">
      <CardHeader
        title="Top products"
        description="By sales in this period"
        action={
          <Link href={`/dashboard/reports?tab=products&range=${range}`} className="flex min-h-9 items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800">
            More <ArrowRight size={15} aria-hidden />
          </Link>
        }
      />
      {!data ? (
        <div className="space-y-3 p-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : data.topProducts.length === 0 ? (
        <EmptyState icon={Package} title="No sales in this period" description="Products you sell will be ranked here." className="py-8" />
      ) : (
        <ol className="space-y-3 p-4 sm:px-5">
          {data.topProducts.map((p, i) => (
            <li key={p.productId} className="flex items-center gap-3">
              <span className="w-4 shrink-0 text-center text-xs font-bold text-slate-400">{i + 1}</span>
              <Thumb src={p.imageUrl} alt="" size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="truncate text-sm font-semibold text-slate-900">{p.name}</p>
                  <p className="shrink-0 text-sm font-bold tabular-nums text-slate-900">{formatRs(p.revenue)}</p>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-1.5 flex-1 rounded-full bg-slate-100">
                    <div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${Math.max(4, (p.revenue / max) * 100)}%` }} />
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-500">{num(p.units)} sold</span>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

const STEP_ICONS: Record<SetupStep["key"], typeof Package> = { product: Package, channel: MessageCircle, order: ShoppingBag };

export function SetupChecklist({ steps }: { steps: SetupStep[] }) {
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);
  return (
    <Card className="overflow-hidden">
      <div className="bg-gradient-to-br from-emerald-50 via-white to-white px-4 py-5 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Get started</p>
        <h2 className="mt-1 text-lg font-extrabold text-slate-900 sm:text-xl">Three steps to your first sale</h2>
        <p className="mt-1 text-sm text-slate-500">Your sales charts appear here after your first order. Shuru karte hain!</p>
        <div className="mt-3 flex items-center gap-3">
          <div className="h-2 flex-1 rounded-full bg-emerald-100 sm:max-w-xs">
            <div className="h-2 rounded-full bg-emerald-500 transition-all" style={{ width: `${(done / steps.length) * 100}%` }} />
          </div>
          <span className="text-xs font-semibold text-slate-600">
            {done} of {steps.length} done
          </span>
        </div>
      </div>
      <ol className="divide-y divide-slate-100">
        {steps.map((s, i) => {
          const Icon = STEP_ICONS[s.key];
          const isNext = next?.key === s.key;
          return (
            <li key={s.key} className="flex items-center gap-3 px-4 py-4 sm:px-6">
              <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", s.done ? "bg-emerald-500 text-white" : isNext ? "bg-emerald-50 text-emerald-700 ring-2 ring-emerald-200" : "bg-slate-100 text-slate-500")}>
                {s.done ? <Check size={18} aria-hidden /> : <Icon size={18} aria-hidden />}
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm font-semibold", s.done ? "text-slate-500 line-through" : "text-slate-900")}>
                  <span className="sr-only">Step {i + 1}: </span>
                  {s.title}
                </p>
                {!s.done && <p className="text-xs text-slate-500">{s.description}</p>}
              </div>
              {!s.done &&
                (isNext ? (
                  <ButtonLink href={s.href} size="sm" className="shrink-0">
                    Start
                  </ButtonLink>
                ) : (
                  <ButtonLink href={s.href} size="sm" variant="secondary" className="shrink-0">
                    Open
                  </ButtonLink>
                ))}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

const ACTIONS = [
  { href: "/dashboard/orders/new", label: "New order", icon: Plus },
  { href: "/dashboard/shipping/calculator", label: "Shipping rates", icon: Calculator },
  { href: "/dashboard/reports", label: "Reports", icon: ChartNoAxesCombined },
  { href: "/dashboard/products?action=new", label: "Add product", icon: Package },
];

export function QuickActions() {
  return (
    <Card>
      <CardHeader title="Quick actions" />
      <div className="grid grid-cols-2 gap-2 p-3 sm:p-4">
        {ACTIONS.map((a) => (
          <Link key={a.href} href={a.href} className="flex min-h-12 items-center gap-2.5 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 transition hover:border-emerald-200 hover:bg-emerald-50/50 hover:text-emerald-800">
            <a.icon size={17} className="shrink-0 text-emerald-600" aria-hidden />
            <span className="truncate">{a.label}</span>
          </Link>
        ))}
      </div>
    </Card>
  );
}
