"use client";

import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useRouter } from "next/navigation";

import { useUrlParams } from "@/components/orders/bits";
import { Badge, Card, CardBody, CardHeader, EmptyState, ErrorState, PageHeader, Select, Skeleton, SkeletonList, StatCard, buttonClasses } from "@/components/ui";
import { cn } from "@/lib/cn";
import { apiGet } from "@/lib/fetcher";
import type { FinanceRow } from "@/services/billing/finance";
import type { PaymentInstructions } from "@/services/billing/payment-info";
import { currentPeriodKey, periodLabel, recentPeriodKeys } from "@/services/billing/period";

import { RevenueColumns, StreamBars, type TrendPoint } from "./charts";
import { HowToPay } from "./HowToPay";
import { compactRs, formatRs } from "./lib";
import { SellerAvatar } from "./SellerAvatar";

interface FinanceResponse {
  periodKey: string;
  periodLabel: string;
  totals: { commission: number; monthlyFee: number; aiFee: number; shippingMargin: number; charges: number; total: number; billed: number; collected: number; outstanding: number; overdue: number };
  rows: FinanceRow[];
  trend: TrendPoint[];
  howToPay: PaymentInstructions;
}

export default function FinancePage() {
  const router = useRouter();
  const { values, set } = useUrlParams(["month"] as const);
  const months = recentPeriodKeys(currentPeriodKey(), 12).reverse();
  const month = values.month || months[0];
  const q = useQuery({ queryKey: ["admin", "finance", month], queryFn: () => apiGet<FinanceResponse>("/api/admin/finance", { month }), placeholderData: (p) => p });
  const d = q.data;
  const t = d?.totals;

  return (
    <>
      <PageHeader
        title="Finance"
        description="Your revenue from every seller, what you've collected and what's still owed."
        actions={
          <>
            <Select aria-label="Month" value={month} onChange={(e) => set({ month: e.target.value === months[0] ? "" : e.target.value })} options={months.map((m) => ({ value: m, label: periodLabel(m) }))} className="min-w-44" />
            <a href={`/api/admin/finance/export?month=${month}`} className={buttonClasses("secondary", "md")} download>
              <Download size={16} aria-hidden /> CSV
            </a>
          </>
        }
      />
      {q.error && !d ? (
        <Card>
          <ErrorState onRetry={() => void q.refetch()} />
        </Card>
      ) : (
        <div className={cn("space-y-4", q.isFetching && "opacity-80")}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <StatCard label="Revenue" loading={!t} value={formatRs(t?.total ?? 0)} hint={d?.periodLabel} />
            <StatCard label="Billed" tone="blue" loading={!t} value={formatRs(t?.billed ?? 0)} hint="on invoices" />
            <StatCard label="Collected" tone="green" loading={!t} value={formatRs(t?.collected ?? 0)} hint="received this month" />
            <StatCard label="Owed now" tone={t?.overdue ? "red" : "amber"} loading={!t} value={formatRs(t?.outstanding ?? 0)} hint={t?.overdue ? <span className="font-semibold text-red-600">{formatRs(t.overdue)} overdue</span> : "nothing overdue"} />
          </div>

          <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader title="Revenue by month" description="Tap a month for its breakdown" />
              <CardBody>{d ? <RevenueColumns points={d.trend} highlight={d.periodKey} /> : <Skeleton className="h-44 w-full" />}</CardBody>
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader title={`Where ${d?.periodLabel ?? "it"} came from`} />
              <CardBody>{t ? <StreamBars totals={t} /> : <Skeleton className="h-40 w-full" />}</CardBody>
            </Card>
          </div>

          <Card>
            <CardHeader title="Revenue per seller" description={d ? `${d.rows.length} ${d.rows.length === 1 ? "seller" : "sellers"} with revenue or money owed` : undefined} />
            {!d ? (
              <SkeletonList rows={5} />
            ) : d.rows.length === 0 ? (
              <EmptyState title="No revenue this month yet" description="Free-plan sellers don't add revenue. Custom plans start billing from their start date." />
            ) : (
              <>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/60 text-right text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <th className="px-5 py-3 text-left">Seller</th>
                        <th className="px-3 py-3">Commission</th>
                        <th className="px-3 py-3">Fee</th>
                        <th className="px-3 py-3">AI</th>
                        <th className="px-3 py-3">Shipping</th>
                        <th className="px-3 py-3">Charges</th>
                        <th className="px-3 py-3">Revenue</th>
                        <th className="px-3 py-3">Collected</th>
                        <th className="px-5 py-3">Owed</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-right tabular-nums">
                      {d.rows.map((r) => (
                        <tr key={r.sellerId} onClick={() => router.push(`/admin/sellers/${r.sellerId}`)} className="cursor-pointer hover:bg-emerald-50/40">
                          <td className="px-5 py-3 text-left">
                            <span className="flex items-center gap-2.5">
                              <SellerAvatar name={r.businessName} size="sm" />
                              <span className="min-w-0">
                                <span className="block truncate font-semibold text-slate-900">{r.businessName}</span>
                                <span className="text-xs text-slate-500">{r.invoiceNumber ?? (r.planType === "free" ? "Free plan" : "Not invoiced")}</span>
                              </span>
                            </span>
                          </td>
                          <td className="px-3 py-3">{formatRs(r.commission)}</td>
                          <td className="px-3 py-3">{formatRs(r.monthlyFee)}</td>
                          <td className="px-3 py-3">{formatRs(r.aiFee)}</td>
                          <td className="px-3 py-3">{formatRs(r.shippingMargin)}</td>
                          <td className="px-3 py-3">{formatRs(r.charges)}</td>
                          <td className="px-3 py-3 font-bold text-slate-900">{formatRs(r.total)}</td>
                          <td className="px-3 py-3 text-emerald-700">{formatRs(r.collected)}</td>
                          <td className={cn("px-5 py-3 font-semibold", r.overdue ? "text-red-600" : "text-slate-900")}>{formatRs(r.outstanding)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-slate-200 text-right font-bold tabular-nums">
                        <td className="px-5 py-3 text-left">Total</td>
                        <td className="px-3 py-3">{formatRs(t!.commission)}</td>
                        <td className="px-3 py-3">{formatRs(t!.monthlyFee)}</td>
                        <td className="px-3 py-3">{formatRs(t!.aiFee)}</td>
                        <td className="px-3 py-3">{formatRs(t!.shippingMargin)}</td>
                        <td className="px-3 py-3">{formatRs(t!.charges)}</td>
                        <td className="px-3 py-3">{formatRs(t!.total)}</td>
                        <td className="px-3 py-3 text-emerald-700">{formatRs(t!.collected)}</td>
                        <td className="px-5 py-3">{formatRs(t!.outstanding)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                <ul className="divide-y divide-slate-100 md:hidden">
                  {d.rows.map((r) => (
                    <li key={r.sellerId}>
                      <button type="button" onClick={() => router.push(`/admin/sellers/${r.sellerId}`)} className="w-full px-4 py-3.5 text-left">
                        <span className="flex items-center gap-3">
                          <SellerAvatar name={r.businessName} size="sm" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold text-slate-900">{r.businessName}</span>
                            <span className="text-xs text-slate-500">{r.invoiceNumber ?? (r.planType === "free" ? "Free plan" : "Not invoiced")}</span>
                          </span>
                          <span className="text-right">
                            <span className="block font-bold tabular-nums text-slate-900">{formatRs(r.total)}</span>
                            {r.outstanding > 0 && <Badge tone={r.overdue ? "red" : "amber"}>owes {compactRs(r.outstanding)}</Badge>}
                          </span>
                        </span>
                        <span className="mt-2 block text-xs text-slate-500">
                          {[
                            r.commission && `Commission ${compactRs(r.commission)}`,
                            r.monthlyFee && `Fee ${compactRs(r.monthlyFee)}`,
                            r.aiFee && `AI ${compactRs(r.aiFee)}`,
                            r.shippingMargin && `Shipping ${compactRs(r.shippingMargin)}`,
                            r.charges && `Charges ${compactRs(r.charges)}`,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "No revenue this month"}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>

          <Card>
            <CardHeader title="How sellers pay you" description="Shown on every invoice and in the seller's Plan & billing" />
            <CardBody>{d ? <HowToPay info={d.howToPay} adminHint /> : <Skeleton className="h-16 w-full" />}</CardBody>
          </Card>
        </div>
      )}
    </>
  );
}
