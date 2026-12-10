"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, CalendarClock, ChevronRight, CircleDollarSign, Clock3, Gavel, Inbox, ShoppingCart, Store, Trash2, UserPlus, Wallet } from "lucide-react";
import Link from "next/link";

import { Button, ButtonLink, Card, CardBody, CardHeader, EmptyState, ErrorState, PageHeader, Skeleton, SkeletonList, StatCard } from "@/components/ui";
import { apiGet } from "@/lib/fetcher";
import type { AttentionItem, OverviewDTO } from "@/services/admin/overview";

import { RevenueColumns, StreamBars } from "./charts";
import { formatDateTime, formatRs, useAdminMe } from "./lib";
import { useQuickSwitcher } from "./QuickSwitcher";
import { SellerAvatar } from "./SellerAvatar";

const ATTENTION_ICON: Record<AttentionItem["kind"], { icon: typeof AlertTriangle; tone: string }> = {
  overdue: { icon: Wallet, tone: "bg-red-50 text-red-600" },
  deletion: { icon: Trash2, tone: "bg-amber-50 text-amber-700" },
  dispute: { icon: Gavel, tone: "bg-orange-50 text-orange-600" },
  plan_ending: { icon: CalendarClock, tone: "bg-violet-50 text-violet-600" },
  suspended: { icon: AlertTriangle, tone: "bg-slate-100 text-slate-600" },
  onboarding: { icon: Clock3, tone: "bg-sky-50 text-sky-700" },
};

export default function OverviewPage() {
  const me = useAdminMe();
  const { open } = useQuickSwitcher();
  const q = useQuery({ queryKey: ["admin", "overview"], queryFn: () => apiGet<OverviewDTO>("/api/admin/overview") });
  const d = q.data;
  const first = me.data?.admin.fullName.split(" ")[0];

  return (
    <>
      <PageHeader
        title={first ? `Assalam o Alaikum, ${first}` : "Overview"}
        description={d ? `Karobar.shop in ${d.periodLabel} so far.` : "Karobar.shop at a glance."}
        actions={
          <>
            <Button variant="secondary" onClick={open} className="hidden sm:inline-flex">
              Switch to a seller
            </Button>
            <ButtonLink href="/admin/invites/new" icon={<UserPlus size={17} aria-hidden />}>
              Invite a business
            </ButtonLink>
          </>
        }
      />

      {q.error && !d ? (
        <Card>
          <ErrorState onRetry={() => void q.refetch()} />
        </Card>
      ) : (
        <div className="space-y-4">
          {d && d.newLeads > 0 && (
            <Link href="/admin/leads" className="flex min-h-12 items-center gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900 transition hover:bg-sky-100">
              <Inbox size={18} className="shrink-0" aria-hidden />
              <span className="flex-1">
                <b>
                  {d.newLeads} new {d.newLeads === 1 ? "enquiry" : "enquiries"}
                </b>{" "}
                from the website
              </span>
              <span className="font-bold">Open leads →</span>
            </Link>
          )}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <StatCard label="Sellers" icon={Store} loading={!d} value={d?.sellers.total ?? 0} hint={d && `${d.sellers.activeThisWeek} active this week · ${d.sellers.newThisMonth} new`} />
            <StatCard label="Orders this month" icon={ShoppingCart} tone="blue" loading={!d} value={d?.orders.thisMonth.toLocaleString("en-US") ?? 0} hint={d && `${formatRs(d.orders.gmv)} sales`} />
            <StatCard label="Your revenue" icon={CircleDollarSign} tone="violet" loading={!d} value={formatRs(d?.revenue.total ?? 0)} hint="this month so far" />
            <StatCard
              label="Owed to you"
              icon={Wallet}
              tone={d && d.money.overdue > 0 ? "red" : "amber"}
              loading={!d}
              value={formatRs(d?.money.outstanding ?? 0)}
              hint={d && (d.money.overdue > 0 ? <span className="font-semibold text-red-600">{formatRs(d.money.overdue)} overdue</span> : "nothing overdue")}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader
                title="Needs your attention"
                description={d ? (d.attention.length ? `${d.attention.length} ${d.attention.length === 1 ? "seller" : "items"}` : undefined) : undefined}
                action={
                  <ButtonLink href="/admin/sellers?overdue=1" variant="ghost" size="sm">
                    Overdue sellers
                  </ButtonLink>
                }
              />
              {!d ? (
                <SkeletonList rows={4} />
              ) : d.attention.length === 0 ? (
                <EmptyState title="All clear" description="No overdue bills, stuck setups or deletion requests." />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {d.attention.slice(0, 8).map((a, i) => {
                    const meta = ATTENTION_ICON[a.kind];
                    const Icon = meta.icon;
                    return (
                      <li key={`${a.sellerId}-${a.kind}-${i}`}>
                        <Link href={`/admin/sellers/${a.sellerId}`} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-slate-50 sm:px-5">
                          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.tone}`}>
                            <Icon size={18} aria-hidden />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold text-slate-900">{a.businessName}</span>
                            <span className="block truncate text-xs text-slate-500">{a.text}</span>
                          </span>
                          {a.amount ? <span className="shrink-0 text-sm font-bold text-red-600">{formatRs(a.amount)}</span> : null}
                          <ChevronRight size={18} className="shrink-0 text-slate-300" aria-hidden />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader title="Revenue this month" description="Accrued so far, by where it comes from" />
              <CardBody>{d ? <StreamBars totals={d.revenue} /> : <Skeleton className="h-40 w-full" />}</CardBody>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader
                title="Platform revenue by month"
                description="Last 6 months, all sellers"
                action={
                  <ButtonLink href="/admin/finance" variant="ghost" size="sm">
                    Finance <ArrowRight size={14} aria-hidden />
                  </ButtonLink>
                }
              />
              <CardBody>{d ? <RevenueColumns points={d.trend} highlight={d.periodKey} /> : <Skeleton className="h-44 w-full" />}</CardBody>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader title={d ? `${d.lastMonth.label} invoices` : "Last month"} />
              <CardBody className="space-y-3">
                {d ? (
                  d.lastMonth.invoices ? (
                    <p className="text-sm text-slate-600">
                      <span className="text-2xl font-extrabold text-slate-900">{d.lastMonth.invoices}</span> issued · {formatRs(d.lastMonth.billed)} billed
                    </p>
                  ) : (
                    <p className="text-sm text-slate-600">No invoices issued yet for {d.lastMonth.label}. They go out automatically on the 1st, or issue them now.</p>
                  )
                ) : (
                  <Skeleton className="h-10 w-full" />
                )}
                <ButtonLink href="/admin/billing" variant="secondary" fullWidth>
                  Open invoices
                </ButtonLink>
              </CardBody>
            </Card>
          </div>

          <Card>
            <CardHeader
              title="Recent admin activity"
              action={
                <ButtonLink href="/admin/activity" variant="ghost" size="sm">
                  See all
                </ButtonLink>
              }
            />
            {!d ? (
              <SkeletonList rows={3} />
            ) : d.recentActivity.length === 0 ? (
              <EmptyState title="Nothing yet" description="Switch-ins, plan changes and charges will show up here." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {d.recentActivity.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                    <SellerAvatar name={a.seller?.businessName ?? a.adminName} size="sm" />
                    <p className="min-w-0 flex-1 text-sm">
                      <span className="font-semibold text-slate-900">{a.label}</span>
                      {a.seller && (
                        <>
                          {" · "}
                          <Link href={`/admin/sellers/${a.seller.id}`} className="text-emerald-700 hover:underline">
                            {a.seller.businessName}
                          </Link>
                        </>
                      )}
                      <span className="block text-xs text-slate-500">
                        {a.adminName} · {formatDateTime(a.at)}
                      </span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
