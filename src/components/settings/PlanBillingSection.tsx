"use client";

import { useQuery } from "@tanstack/react-query";
import { CalendarClock, ChevronRight, Gift, Handshake, Receipt } from "lucide-react";
import { useState } from "react";

import { HowToPay } from "@/components/admin/HowToPay";
import { Card, CardBody, CardHeader, EmptyState, ErrorState, Modal, SkeletonText, StatusBadge } from "@/components/ui";
import { cn } from "@/lib/cn";
import { apiGet } from "@/lib/fetcher";
import type { InvoiceDTO } from "@/services/billing/invoices";
import { paymentMethodLabel, planSummary } from "@/services/billing/labels";
import type { SellerBillingDTO } from "@/services/billing/seller";
import { formatDate, formatRs } from "@/services/orders/format";

/** Read-only plan, invoices and how to pay Karobar (Settings → Plan & billing). */
export default function PlanBillingSection() {
  const q = useQuery({ queryKey: ["billing"], queryFn: () => apiGet<SellerBillingDTO>("/api/billing") });
  const [open, setOpen] = useState<InvoiceDTO | null>(null);
  if (q.isLoading) return <Card className="p-5"><SkeletonText lines={6} /></Card>;
  if (q.error || !q.data) return <Card><ErrorState onRetry={() => void q.refetch()} /></Card>;
  const d = q.data;
  const free = d.plan.planType === "free";

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="flex items-start gap-3.5">
          <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl", free ? "bg-emerald-50 text-emerald-600" : "bg-violet-50 text-violet-600")}>
            {free ? <Gift size={22} aria-hidden /> : <Handshake size={22} aria-hidden />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Your plan</p>
            <p className="text-lg font-extrabold text-slate-900">{free ? "Free" : "Custom plan"}</p>
            <p className="text-sm text-slate-600">{free ? "You pay nothing for Karobar right now. Enjoy!" : planSummary(d.plan)}</p>
            {d.plan.validUntil && <p className="mt-1 text-xs text-slate-500">Agreed until {formatDate(d.plan.validUntil)}</p>}
          </div>
        </CardBody>
        {d.upcomingPlan && (
          <div className="flex gap-2.5 border-t border-violet-100 bg-violet-50/60 px-4 py-3 text-sm text-violet-900 sm:px-5">
            <CalendarClock size={17} className="mt-0.5 shrink-0" aria-hidden />
            <p>
              From <strong>{formatDate(d.upcomingPlan.validFrom)}</strong>: {planSummary(d.upcomingPlan)}
            </p>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <Card>
          <CardBody>
            <p className="text-sm text-slate-500">Balance due</p>
            <p className={cn("text-xl sm:text-2xl font-extrabold", d.balanceDue > 0 ? "text-slate-900" : "text-emerald-700")}>{d.balanceDue > 0 ? formatRs(d.balanceDue) : "All paid"}</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-sm text-slate-500">{d.thisMonth.periodLabel} so far</p>
            <p className="text-xl font-extrabold text-slate-900 sm:text-2xl">{formatRs(d.thisMonth.estimate)}</p>
            <p className="text-xs text-slate-500">Billed on the 1st</p>
          </CardBody>
        </Card>
      </div>

      {d.thisMonth.lines.length > 0 && (
        <Card>
          <CardHeader title="What's counted so far" description="An estimate — the final amounts are on your invoice" />
          <CardBody>
            <ul className="space-y-2 text-sm">
              {d.thisMonth.lines.map((l, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span className="text-slate-600">{l.description}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatRs(l.amount)}</span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader title="Invoices" />
        {d.invoices.length === 0 ? (
          <EmptyState icon={Receipt} title="No invoices yet" description={free ? "You're on the Free plan, so there's nothing to pay." : "Your first invoice comes on the 1st of next month."} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {d.invoices.map((inv) => (
              <li key={inv.id}>
                <button type="button" onClick={() => setOpen(inv)} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 sm:px-5">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-slate-900">{inv.periodLabel}</span>
                    <span className="block text-xs text-slate-500">
                      {inv.invoiceNumber}
                      {inv.balance > 0 && inv.dueAt ? ` · due ${formatDate(inv.dueAt)}` : ""}
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-1">
                    <span className="font-bold tabular-nums">{formatRs(inv.total)}</span>
                    <StatusBadge status={inv.status} />
                  </span>
                  <ChevronRight size={18} className="text-slate-300" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {d.charges.length > 0 && (
        <Card>
          <CardHeader title="Other charges" description="Added to your next invoice" />
          <ul className="divide-y divide-slate-100">
            {d.charges.map((c) => (
              <li key={c.id} className="flex justify-between gap-3 px-4 py-3 text-sm sm:px-5">
                <span>
                  <span className="block font-medium text-slate-900">{c.description}</span>
                  {c.dueDate && <span className="text-xs text-slate-500">Due {formatDate(c.dueDate)}</span>}
                </span>
                <span className="font-semibold tabular-nums">{formatRs(c.amount)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardHeader title="How to pay" />
        <CardBody>
          <HowToPay info={d.howToPay} />
        </CardBody>
      </Card>

      <Modal open={Boolean(open)} onClose={() => setOpen(null)} title={open ? `${open.periodLabel} invoice` : ""} description={open ? `${open.invoiceNumber}${open.issuedAt ? ` · issued ${formatDate(open.issuedAt)}` : ""}` : undefined}>
        {open && (
          <div className="space-y-4 pb-2">
            <ul className="divide-y divide-slate-100 text-sm">
              {open.lines.map((l, i) => (
                <li key={i} className="flex justify-between gap-4 py-2.5">
                  <span className="text-slate-700">{l.description}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatRs(l.amount)}</span>
                </li>
              ))}
            </ul>
            <dl className="space-y-1 border-t border-slate-200 pt-3 text-sm">
              <div className="flex justify-between font-bold">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatRs(open.total)}</dd>
              </div>
              {open.payments.map((p, i) => (
                <div key={i} className="flex justify-between text-emerald-700">
                  <dt>
                    Paid {formatDate(p.at)} · {paymentMethodLabel(p.method)}
                  </dt>
                  <dd className="tabular-nums">−{formatRs(p.amount)}</dd>
                </div>
              ))}
              <div className="flex justify-between text-base font-extrabold">
                <dt>Balance due</dt>
                <dd className="tabular-nums">{formatRs(open.balance)}</dd>
              </div>
            </dl>
            {open.balance > 0 && <HowToPay info={d.howToPay} reference={open.invoiceNumber} />}
          </div>
        )}
      </Modal>
    </div>
  );
}
