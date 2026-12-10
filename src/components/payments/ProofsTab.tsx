"use client";

import { ImageIcon, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Pagination, ResponsiveTable, SkeletonList, StatusBadge, type Column } from "@/components/ui";
import { formatDateTime, formatRs } from "@/services/orders/format";
import type { PaymentDTO } from "@/types/payments";

import { usePayments } from "./hooks";
import { RECORD_STATUS_LABEL, paymentSourceLabel } from "./labels";
import ProofReviewModal from "./ProofReviewModal";

function DiffBadge({ p }: { p: PaymentDTO }) {
  const claimed = p.claimedAmount ?? p.amount;
  const due = p.order?.due ?? p.expectedAmount;
  if (claimed === due) return <Badge tone="green">Matches due</Badge>;
  return claimed < due ? <Badge tone="amber">{formatRs(due - claimed)} short</Badge> : <Badge tone="blue">{formatRs(claimed - due)} extra</Badge>;
}

const historyColumns: Column<PaymentDTO>[] = [
  { key: "order", header: "Order", primary: true, cell: (p) => <span className="font-semibold text-slate-900">{p.orderNumber ?? "—"}<span className="font-medium text-slate-600 md:hidden"> · {formatRs(p.amount)}</span></span> },
  { key: "when", header: "Date", primary: true, cell: (p) => <span className="text-slate-500">{formatDateTime(p.verifiedAt ?? p.createdAt)} · {paymentSourceLabel(p)}</span> },
  { key: "customer", header: "Customer", hideOnMobile: true, cell: (p) => p.customerName ?? "—" },
  { key: "ref", header: "Reference", hideOnMobile: true, cell: (p) => <span className="text-slate-500">{p.reference ?? p.gatewayTxnId ?? "—"}</span> },
  { key: "amount", header: "Amount", align: "right", hideOnMobile: true, cell: (p) => <span className="font-semibold text-slate-900">{formatRs(p.amount)}</span> },
  { key: "status", header: "Status", hideOnMobile: true, cell: (p) => <StatusBadge status={p.status} label={RECORD_STATUS_LABEL[p.status]} /> },
];

export default function ProofsTab() {
  const router = useRouter();
  const [reviewing, setReviewing] = useState<PaymentDTO | null>(null);
  const [page, setPage] = useState(1);
  const queue = usePayments({ status: "submitted", limit: 50 });
  const history = usePayments({ page, limit: 15 });
  const proofs = queue.data?.items ?? [];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Screenshots to check" description="Customers who paid by bank transfer or wallet. Check your account, then approve." />
        {queue.isLoading ? (
          <SkeletonList rows={3} />
        ) : queue.error ? (
          <ErrorState onRetry={() => void queue.refetch()} />
        ) : proofs.length === 0 ? (
          <EmptyState icon={ShieldCheck} title="All caught up" description="New payment screenshots from customers will show up here." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {proofs.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
                <button type="button" onClick={() => setReviewing(p)} className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-slate-400" aria-label={`View screenshot for ${p.orderNumber}`}>
                  {p.proofUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- private GridFS file
                    <img src={p.proofUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <ImageIcon size={20} aria-hidden />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold text-slate-900">
                    {formatRs(p.claimedAmount ?? p.amount)} <span className="font-medium text-slate-500">· {p.customerName}</span>
                  </p>
                  <p className="truncate text-sm text-slate-500">
                    <span className="font-medium text-slate-700">{p.orderNumber}</span>{" "}
                    · {paymentSourceLabel(p)} · {formatDateTime(p.createdAt)}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                    <DiffBadge p={p} />
                    <span>Due {formatRs(p.order?.due ?? p.expectedAmount)}</span>
                  </div>
                </div>
                <Button size="sm" onClick={() => setReviewing(p)} className="shrink-0">
                  Check
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="All payments" description="Every payment recorded on your orders." />
        <ResponsiveTable
          columns={historyColumns}
          rows={history.data?.items}
          loading={history.isLoading || history.isFetching}
          error={history.error}
          onRetry={() => void history.refetch()}
          getRowKey={(p) => p.id}
          onRowClick={(p) => router.push(`/dashboard/orders/${p.orderId}`)}
          mobileAside={(p) => <StatusBadge status={p.status} label={RECORD_STATUS_LABEL[p.status]} />}
          empty={<EmptyState title="No payments yet" description="Payments you approve or mark as paid will be listed here." />}
          caption="All payments"
        />
        {history.data && history.data.totalPages > 1 && <Pagination page={page} totalPages={history.data.totalPages} total={history.data.total} limit={15} onPageChange={setPage} className="border-t border-slate-100" />}
      </Card>

      {reviewing && <ProofReviewModal key={reviewing.id} payment={reviewing} onClose={() => setReviewing(null)} />}
    </div>
  );
}
