"use client";

import { Check, Copy, MessageCircle, Plus, ReceiptText } from "lucide-react";
import { useState } from "react";

import ProofReviewModal from "@/components/payments/ProofReviewModal";
import MarkPaidModal from "@/components/payments/MarkPaidModal";
import { useOrderPayments } from "@/components/payments/hooks";
import { RECORD_STATUS_LABEL, paymentSourceLabel } from "@/components/payments/labels";
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, SkeletonText, StatusBadge, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { PAYMENT_METHOD_LABELS } from "@/constants/payments";
import { formatDate, formatDateTime, formatRs } from "@/services/orders/format";
import type { OrderDTO } from "@/types/order";
import type { PaymentDTO } from "@/types/payments";

const waShare = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

/**
 * Payment section of the order detail screen (Phase 3B): paid / due, proofs to approve, the
 * customer's pay link (copy / WhatsApp), a "request remaining" message and "Mark as paid".
 */
export default function PaymentPanel({ order }: { order: OrderDTO }) {
  const toast = useToast();
  const query = useOrderPayments(order.id);
  const [reviewing, setReviewing] = useState<PaymentDTO | null>(null);
  const [marking, setMarking] = useState(false);
  const [copied, setCopied] = useState(false);
  const data = query.data;

  if (query.isLoading) {
    return (
      <Card>
        <CardHeader title="Payment" />
        <CardBody>
          <SkeletonText lines={3} />
        </CardBody>
      </Card>
    );
  }
  if (!data) {
    return (
      <Card>
        <ErrorState title="Couldn't load payments" onRetry={() => void query.refetch()} />
      </Card>
    );
  }

  const toCheck = data.payments.filter((p) => p.status === "submitted");
  const history = data.payments.filter((p) => p.status !== "submitted" && p.status !== "pending");
  const cancelled = order.status === "cancelled";
  const closed = cancelled || order.status === "returned";
  const cod = data.paymentMethod === "cod";
  const cash = data.courierCash;
  const pct = data.total > 0 ? Math.min(100, Math.round((data.amountPaid / data.total) * 100)) : 0;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(data.payUrl);
      setCopied(true);
      toast.success("Payment link copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy — long-press the link to copy it");
    }
  };

  return (
    <Card>
      <CardHeader
        title="Payment"
        description={PAYMENT_METHOD_LABELS[data.paymentMethod]}
        action={toCheck.length > 0 ? <Badge tone="blue" dot>{toCheck.length} to check</Badge> : <StatusBadge status={data.paymentStatus} />}
      />
      <CardBody className="space-y-4">
        {cod && data.amountPaid === 0 && !closed && (
          <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
            The rider collects <span className="font-semibold text-slate-900">{formatRs(data.due)}</span> in cash on delivery.
          </p>
        )}
        {cash && (
          <p className={cn("rounded-xl px-3 py-2.5 text-sm", cash.outstanding === 0 ? "bg-emerald-50 text-emerald-900" : cash.overdue ? "bg-red-50 text-red-900" : "bg-amber-50 text-amber-900")}>
            {cash.outstanding === 0 ? (
              <>
                <span className="font-semibold">{cash.courierName} paid you</span> the {formatRs(cash.amount)} the customer paid on delivery.
              </>
            ) : (
              <>
                <span className="font-semibold">
                  {cash.courierName} owes you {formatRs(cash.outstanding)}
                </span>{" "}
                — the customer paid the rider. {cash.dueAt ? `${cash.overdue ? "It was due" : "Expected by"} ${formatDate(cash.dueAt)}.` : ""}
              </>
            )}
          </p>
        )}
        {(!cod || data.amountPaid > 0) && (
        <div>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-slate-500">
              Paid <span className="font-semibold text-slate-900">{formatRs(data.amountPaid)}</span> of {formatRs(data.total)}
            </span>
            {data.overpaidBy > 0 ? (
              <span className="font-semibold text-blue-700">Overpaid {formatRs(data.overpaidBy)}</span>
            ) : data.due > 0 ? (
              <span className="font-semibold text-amber-700">{formatRs(data.due)} due</span>
            ) : (
              <span className="font-semibold text-emerald-700">Fully paid</span>
            )}
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Paid so far">
            <div className={cn("h-full rounded-full", pct >= 100 ? "bg-emerald-500" : "bg-amber-400")} style={{ width: `${pct}%` }} />
          </div>
          {data.amountRefunded > 0 && <p className="mt-2 text-sm text-slate-500">Refunded to the customer: <span className="font-semibold text-slate-900">{formatRs(data.amountRefunded)}</span></p>}
        </div>
        )}

        {toCheck.length > 0 && (
          <ul className="space-y-2">
            {toCheck.map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50/60 p-3">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold text-slate-900">{formatRs(p.claimedAmount ?? p.amount)} screenshot</p>
                  <p className="truncate text-xs text-slate-500">
                    {paymentSourceLabel(p)} · {formatDateTime(p.createdAt)}
                  </p>
                </div>
                <Button size="sm" onClick={() => setReviewing(p)}>
                  Check
                </Button>
              </li>
            ))}
          </ul>
        )}

        {history.length > 0 && (
          <ul className="divide-y divide-slate-100 text-sm">
            {history.map((p) => (
              <li key={p.id} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className={cn("font-medium", p.status === "verified" ? "text-slate-900" : "text-slate-500 line-through decoration-slate-300")}>
                    {formatRs(p.status === "verified" ? p.amount : p.claimedAmount ?? p.amount)} · {paymentSourceLabel(p)}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {formatDateTime(p.verifiedAt ?? p.createdAt)}
                    {p.reference ? ` · ${p.reference}` : ""}
                    {p.rejectionReason ? ` · ${p.rejectionReason}` : ""}
                  </p>
                </div>
                <StatusBadge status={p.status} label={p.status === "verified" && p.method === "cod" && p.provider !== "cash" ? "Rider collected" : RECORD_STATUS_LABEL[p.status]} />
              </li>
            ))}
          </ul>
        )}

        {!closed && !(cod && data.amountPaid === 0) && (
          <div className="space-y-2 border-t border-slate-100 pt-4">
            {data.due > 0 && (
              <div className="flex gap-2">
                <a
                  href={waShare(data.messages.requestRemaining ?? data.messages.share)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 text-sm font-semibold text-white shadow-sm hover:brightness-95"
                >
                  <MessageCircle size={16} aria-hidden />
                  {data.messages.requestRemaining ? "Ask for the rest" : "Send pay link"}
                </a>
                <Button variant="secondary" size="icon" onClick={copy} aria-label="Copy payment link" title="Copy payment link">
                  {copied ? <Check size={18} className="text-emerald-600" /> : <Copy size={18} />}
                </Button>
              </div>
            )}
            <Button variant="secondary" fullWidth icon={data.due > 0 ? <ReceiptText size={16} aria-hidden /> : <Plus size={16} aria-hidden />} onClick={() => setMarking(true)}>
              {data.due > 0 ? "Mark as paid" : "Record another payment"}
            </Button>
          </div>
        )}
      </CardBody>

      {reviewing && <ProofReviewModal key={reviewing.id} payment={reviewing} onClose={() => setReviewing(null)} />}
      {marking && <MarkPaidModal orderId={order.id} orderNumber={order.orderNumber} due={data.due} onClose={() => setMarking(false)} />}
    </Card>
  );
}
