"use client";

import { Banknote, Truck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button, EmptyState, ErrorState, Pagination, SkeletonList } from "@/components/ui";
import { formatDate, formatDateTime, formatRs } from "@/services/orders/format";
import type { ClaimDTO, RefundDTO } from "@/types/returns";

import { ClaimStatusBadge, RefundStatusBadge } from "./bits";
import { useClaims, useRefunds } from "./hooks";
import { CLAIM_TYPE_LABELS, REFUND_METHOD_LABELS, REFUND_SOURCE_LABELS } from "./labels";
import { FailRefundModal, FileClaimModal, PayRefundModal, ResolveClaimModal } from "./modals";

// ---------------------------------------------------------------------------
// Refunds
// ---------------------------------------------------------------------------

export function RefundRow({ refund, showOrder = true }: { refund: RefundDTO; showOrder?: boolean }) {
  const [paying, setPaying] = useState(false);
  const [failing, setFailing] = useState(false);
  const dest = refund.destination;
  return (
    <li className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-base font-bold tabular-nums text-slate-900">{formatRs(refund.amount)}</span>
          <RefundStatusBadge status={refund.status} />
          <span className="text-xs font-medium text-slate-500">{REFUND_SOURCE_LABELS[refund.source]}</span>
        </div>
        <p className="mt-0.5 text-sm text-slate-600">
          {showOrder && (
            <>
              <Link href={`/dashboard/orders/${refund.orderId}`} className="-my-3 inline-block py-3 font-semibold text-emerald-700 hover:underline">
                {refund.orderNumber}
              </Link>{" "}
              · {refund.customerName} ·{" "}
            </>
          )}
          {REFUND_METHOD_LABELS[refund.method]}
          {refund.toOriginalMethod ? " (original payment)" : ""}
          {dest?.accountNumber ? ` · ${dest.accountTitle ? `${dest.accountTitle}, ` : ""}${dest.accountNumber}` : ""}
        </p>
        <p className="text-xs text-slate-500">
          {refund.status === "completed" && refund.completedAt
            ? `Paid ${formatDateTime(refund.completedAt)} · ref ${refund.reference}`
            : refund.status === "failed"
              ? `Failed: ${refund.failureReason}`
              : `Recorded ${formatDateTime(refund.createdAt)}${refund.reason && refund.reason !== REFUND_SOURCE_LABELS[refund.source] ? ` · ${refund.reason}` : ""}`}
        </p>
      </div>
      {refund.status === "pending" && (
        <div className="flex gap-2 [&>button]:flex-1 sm:[&>button]:flex-none">
          <Button variant="ghost" onClick={() => setFailing(true)}>
            Didn&apos;t go through
          </Button>
          <Button icon={<Banknote size={16} aria-hidden />} onClick={() => setPaying(true)}>
            Mark as paid
          </Button>
        </div>
      )}
      {paying && <PayRefundModal refund={refund} onClose={() => setPaying(false)} />}
      {failing && <FailRefundModal refund={refund} onClose={() => setFailing(false)} />}
    </li>
  );
}

export function RefundsList({ status = "pending" }: { status?: string }) {
  const [page, setPage] = useState(1);
  const q = useRefunds({ status, page });
  if (q.isLoading) return <SkeletonList rows={4} />;
  if (q.error || !q.data) return <ErrorState onRetry={() => void q.refetch()} />;
  if (!q.data.items.length) {
    return <EmptyState icon={Banknote} title="No refunds to pay" description="Approved refunds show up here. Pay the customer, then mark the refund as paid with the reference." />;
  }
  return (
    <>
      <ul className="-mx-4 divide-y divide-slate-100 sm:-mx-5">
        {q.data.items.map((r) => (
          <RefundRow key={r.id} refund={r} />
        ))}
      </ul>
      <Pagination page={q.data.page} totalPages={q.data.totalPages} total={q.data.total} limit={q.data.limit} onPageChange={setPage} className="mt-4" />
    </>
  );
}

// ---------------------------------------------------------------------------
// Claims
// ---------------------------------------------------------------------------

export function ClaimRow({ claim, showOrder = true }: { claim: ClaimDTO; showOrder?: boolean }) {
  const [filing, setFiling] = useState(false);
  const [resolving, setResolving] = useState(false);
  const active = claim.status === "open" || claim.status === "filed";
  return (
    <li className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-900">{CLAIM_TYPE_LABELS[claim.type]}</span>
          <ClaimStatusBadge status={claim.status} />
        </div>
        <p className="mt-0.5 text-sm text-slate-600">
          {showOrder && (
            <>
              <Link href={`/dashboard/orders/${claim.orderId}`} className="-my-3 inline-block py-3 font-semibold text-emerald-700 hover:underline">
                {claim.orderNumber}
              </Link>{" "}
              ·{" "}
            </>
          )}
          {claim.courierName}
          {claim.trackingNumber ? ` · ${claim.trackingNumber}` : ""} · declared {formatRs(claim.declaredValue)}
        </p>
        <p className="text-xs text-slate-500">
          {claim.status === "open" && `${claim.howToFile} · needs ${claim.proofNeeded.toLowerCase()} · usually ${claim.timeline}`}
          {claim.status === "filed" && `Ref ${claim.courierReference}${claim.expectedBy ? ` · decision expected by ${formatDate(claim.expectedBy)}` : ` · ${claim.timeline}`}`}
          {claim.status === "reimbursed" && `Courier paid ${formatRs(claim.reimbursedAmount ?? 0)} on ${formatDate(claim.resolvedAt)}`}
          {claim.status === "rejected" && `Rejected: ${claim.rejectionReason}`}
        </p>
      </div>
      {active && (
        <div className="flex gap-2 [&>button]:flex-1 sm:[&>button]:flex-none">
          {claim.status === "open" && (
            <Button variant="secondary" onClick={() => setFiling(true)}>
              Filed with courier
            </Button>
          )}
          <Button variant={claim.status === "filed" ? "primary" : "ghost"} onClick={() => setResolving(true)}>
            Courier decided
          </Button>
        </div>
      )}
      {filing && <FileClaimModal claim={claim} onClose={() => setFiling(false)} />}
      {resolving && <ResolveClaimModal claim={claim} onClose={() => setResolving(false)} />}
    </li>
  );
}

export function ClaimsList({ status = "active" }: { status?: string }) {
  const q = useClaims({ status });
  if (q.isLoading) return <SkeletonList rows={2} />;
  if (q.error || !q.data) return <ErrorState onRetry={() => void q.refetch()} />;
  if (!q.data.length) {
    return (
      <EmptyState
        icon={Truck}
        title="No open courier claims"
        description="Lost or damaged parcel? Open the order and tap “Report a courier problem”."
        className="py-8"
      />
    );
  }
  return (
    <ul className="-mx-4 divide-y divide-slate-100 sm:-mx-5">
      {q.data.map((c) => (
        <ClaimRow key={c.id} claim={c} />
      ))}
    </ul>
  );
}

