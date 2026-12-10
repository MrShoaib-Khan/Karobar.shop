"use client";

import { Download, ScrollText } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Card, EmptyState, Field, Pagination, ResponsiveTable, SearchInput, Select, StatusBadge, TextInput, buttonClasses, type Column } from "@/components/ui";
import { LEDGER_ENTRY_TYPES } from "@/constants/ledger";
import { cn } from "@/lib/cn";
import { LEDGER_TYPE_LABELS } from "@/services/ledger/labels";
import { formatDate, formatRs } from "@/services/orders/format";
import type { LedgerEntryDTO } from "@/types/payments";

import { ledgerExportUrl, useLedger, type LedgerParams } from "./hooks";
import { courierLabel } from "./labels";

const PAGE_SIZE = 25;

function Amount({ e }: { e: LedgerEntryDTO }) {
  const pendingIn = e.type === "cod_expected";
  return (
    <span className={cn("font-semibold tabular-nums", pendingIn ? "text-slate-500" : e.direction === "credit" ? "text-emerald-700" : "text-slate-900")}>
      {pendingIn ? "" : e.direction === "credit" ? "+ " : "− "}
      {formatRs(e.amount)}
    </span>
  );
}

const STATUS_LABEL: Record<string, string> = { pending: "Pending", settled: "Done", cancelled: "Cancelled" };

const columns: Column<LedgerEntryDTO>[] = [
  { key: "type", header: "Entry", primary: true, cell: (e) => <span className="font-semibold text-slate-900">{LEDGER_TYPE_LABELS[e.type]}</span> },
  {
    key: "details",
    header: "Details",
    primary: true,
    cell: (e) => (
      <span className="text-slate-500">
        {formatDate(e.occurredAt)}
        {e.orderNumber && <span className="font-medium text-slate-700"> · {e.orderNumber}</span>}
        {e.courier && ` · ${courierLabel(e.courier)}`}
        {(e.reference || e.trackingNumber) && <span className="hidden lg:inline"> · {e.reference ?? e.trackingNumber}</span>}
      </span>
    ),
  },
  { key: "status", header: "Status", hideOnMobile: true, cell: (e) => <StatusBadge status={e.overdue ? "overdue" : e.status === "settled" ? "completed" : e.status} label={e.overdue ? "Late" : STATUS_LABEL[e.status]} /> },
  { key: "amount", header: "Amount", align: "right", hideOnMobile: true, cell: (e) => <Amount e={e} /> },
];

export default function LedgerTab() {
  const router = useRouter();
  const [params, setParams] = useState<LedgerParams>({ page: 1, limit: PAGE_SIZE });
  const query = useLedger(params);
  const set = (patch: Partial<LedgerParams>) => setParams((p) => ({ ...p, ...patch, page: patch.page ?? 1 }));

  return (
    <Card>
      <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-4 sm:px-5 lg:flex-row lg:items-end">
        <div className="min-w-0 flex-1">
          <SearchInput placeholder="Order, tracking or reference" onSearch={(search) => set({ search: search || undefined })} />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:flex">
          <Field label="Type" className="col-span-2 sm:col-span-1 lg:w-48">
            <Select value={params.type ?? ""} onChange={(e) => set({ type: e.target.value || undefined })} options={[{ value: "", label: "All entries" }, ...LEDGER_ENTRY_TYPES.map((t) => ({ value: t, label: LEDGER_TYPE_LABELS[t] }))]} />
          </Field>
          <Field label="From" className="lg:w-40">
            <TextInput type="date" value={params.from ?? ""} onChange={(e) => set({ from: e.target.value || undefined })} />
          </Field>
          <Field label="To" className="lg:w-40">
            <TextInput type="date" value={params.to ?? ""} onChange={(e) => set({ to: e.target.value || undefined })} />
          </Field>
        </div>
        <a href={ledgerExportUrl(params)} className={buttonClasses("secondary", "md", "shrink-0")} download>
          <Download size={16} aria-hidden /> Export CSV
        </a>
      </div>
      <ResponsiveTable
        columns={columns}
        rows={query.data?.items}
        loading={query.isLoading || query.isFetching}
        error={query.error}
        onRetry={() => void query.refetch()}
        getRowKey={(e) => e.id}
        onRowClick={(e) => e.orderId && router.push(`/dashboard/orders/${e.orderId}`)}
        mobileAside={(e) => <Amount e={e} />}
        empty={<EmptyState icon={ScrollText} title="No entries" description="Payments, COD, delivery charges, refunds and fees will be listed here." />}
        caption="Ledger"
      />
      {query.data && <Pagination page={query.data.page} totalPages={query.data.totalPages} total={query.data.total} limit={PAGE_SIZE} onPageChange={(page) => set({ page })} className="border-t border-slate-100" />}
    </Card>
  );
}
