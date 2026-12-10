"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, FileText, Receipt } from "lucide-react";
import { useState } from "react";

import { useUrlParams } from "@/components/orders/bits";
import { Button, Card, CardBody, ConfirmDialog, EmptyState, ErrorState, PageHeader, Pagination, SearchInput, Select, Skeleton, SkeletonList, Tabs, type TabItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import { apiGet } from "@/lib/fetcher";
import type { Paginated } from "@/lib/api";
import type { AdminInvoiceDTO } from "@/services/billing/invoices";
import { periodLabel, previousPeriodKey, recentPeriodKeys } from "@/services/billing/period";

import { useAdminAction } from "./dialogs";
import { InvoiceList } from "./InvoiceList";
import { formatRs } from "./lib";

type Status = "open" | "overdue" | "paid" | "void" | "all";
type InvoicesResponse = Paginated<AdminInvoiceDTO & { businessName: string }> & { summary: { openCount: number; openAmount: number; overdueCount: number; overdueAmount: number } };
interface RunPreview {
  periodKey: string;
  periodLabel: string;
  rows: { sellerId: string; businessName: string; total: number; invoice: { id: string; invoiceNumber: string } | null }[];
  toIssue: { count: number; total: number };
}

function RunBilling() {
  const months = recentPeriodKeys(previousPeriodKey(), 6).reverse();
  const [month, setMonth] = useState(months[0]);
  const [confirm, setConfirm] = useState(false);
  const q = useQuery({ queryKey: ["admin", "billing-preview", month], queryFn: () => apiGet<RunPreview>("/api/admin/billing", { month }) });
  const run = useAdminAction<{ periodKey: string }>("/api/admin/billing", "Invoices issued", () => setConfirm(false));
  const p = q.data;
  const done = p && p.toIssue.count === 0;
  return (
    <Card className="mb-4">
      <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", done ? "bg-emerald-50 text-emerald-600" : "bg-violet-50 text-violet-600")}>
          {done ? <CheckCircle2 size={22} aria-hidden /> : <FileText size={22} aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          {!p ? (
            <Skeleton className="h-10 w-64" />
          ) : done ? (
            <>
              <p className="font-bold text-slate-900">{p.periodLabel} is billed</p>
              <p className="text-sm text-slate-500">{p.rows.filter((r) => r.invoice).length} invoices out. New ones go out automatically on the 1st.</p>
            </>
          ) : (
            <>
              <p className="font-bold text-slate-900">
                {p.toIssue.count} {p.toIssue.count === 1 ? "seller" : "sellers"} to bill for {p.periodLabel}
              </p>
              <p className="text-sm text-slate-500">{formatRs(p.toIssue.total)} in total · sellers already billed are skipped</p>
            </>
          )}
        </div>
        </div>
        <div className="flex gap-2">
          <div className="flex-1 sm:flex-none">
            <Select aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)} options={months.map((m) => ({ value: m, label: periodLabel(m) }))} className="sm:w-44" />
          </div>
          {!done && (
            <Button onClick={() => setConfirm(true)} disabled={!p || q.isFetching} className="shrink-0">
              Issue invoices
            </Button>
          )}
        </div>
      </CardBody>
      <ConfirmDialog
        open={confirm}
        title={p ? `Issue ${p.toIssue.count} invoices for ${p.periodLabel}?` : "Issue invoices?"}
        description="Each seller sees their invoice in Settings → Plan & billing, with how to pay you."
        confirmLabel="Issue invoices"
        loading={run.isPending}
        onConfirm={() => run.mutate({ periodKey: month })}
        onCancel={() => setConfirm(false)}
      >
        {p && (
          <ul className="max-h-60 space-y-1.5 overflow-y-auto text-sm">
            {p.rows
              .filter((r) => !r.invoice && r.total > 0)
              .map((r) => (
                <li key={r.sellerId} className="flex justify-between gap-3">
                  <span className="truncate text-slate-700">{r.businessName}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatRs(r.total)}</span>
                </li>
              ))}
          </ul>
        )}
      </ConfirmDialog>
    </Card>
  );
}

export default function BillingPage() {
  const { values, page, set } = useUrlParams(["status", "search"] as const);
  const status = (values.status || "open") as Status;
  const params = { status, search: values.search || undefined, page, limit: 20 };
  const q = useQuery({ queryKey: ["admin", "invoices", params], queryFn: () => apiGet<InvoicesResponse>("/api/admin/invoices", params), placeholderData: (p) => p });
  const sum = q.data?.summary;
  const tabs: TabItem<Status>[] = [
    { value: "open", label: "Unpaid", count: sum?.openCount },
    { value: "overdue", label: "Overdue", count: sum?.overdueCount },
    { value: "paid", label: "Paid" },
    { value: "void", label: "Void" },
    { value: "all", label: "All" },
  ];
  return (
    <>
      <PageHeader title="Invoices" description="Monthly bills to sellers: commission, monthly fee, AI fees and your charges." />
      <RunBilling />
      <div className="mb-4 grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-card">
          <p className="text-sm text-slate-500">Unpaid</p>
          <p className="text-xl font-extrabold text-slate-900 sm:text-2xl">{sum ? formatRs(sum.openAmount) : "…"}</p>
        </div>
        <div className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-card">
          <p className="text-sm text-slate-500">Overdue</p>
          <p className={cn("text-xl font-extrabold sm:text-2xl", sum?.overdueAmount ? "text-red-600" : "text-slate-900")}>{sum ? formatRs(sum.overdueAmount) : "…"}</p>
        </div>
      </div>
      <Card>
        <div className="space-y-3 border-b border-slate-100 px-4 pb-3 pt-3 sm:px-5">
          <Tabs<Status> items={tabs} value={status} onChange={(v) => set({ status: v === "open" ? "" : v })} ariaLabel="Invoice status" />
          <SearchInput defaultValue={values.search} onSearch={(v) => set({ search: v })} placeholder="Invoice number or business" />
        </div>
        {q.isLoading ? (
          <SkeletonList rows={5} />
        ) : q.error && !q.data ? (
          <ErrorState onRetry={() => void q.refetch()} />
        ) : (
          <div className={cn(q.isFetching && "opacity-70")}>
            <InvoiceList
              invoices={q.data?.items ?? []}
              showSeller
              empty={<EmptyState icon={Receipt} title={status === "open" ? "Nothing unpaid" : "No invoices here"} description="Invoices are issued on the 1st for the month before." />}
            />
            {q.data && <Pagination page={q.data.page} totalPages={q.data.totalPages} total={q.data.total} limit={q.data.limit} onPageChange={(p) => set({ page: p })} className="border-t border-slate-100" />}
          </div>
        )}
      </Card>
    </>
  );
}
