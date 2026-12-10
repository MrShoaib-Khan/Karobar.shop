"use client";

import { ExternalLink, ImageOff } from "lucide-react";
import { useState } from "react";

import { Badge, Button, Field, Modal, TextInput, Textarea, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDateTime, formatRs } from "@/services/orders/format";
import type { PaymentDTO } from "@/types/payments";

import { fieldErr, FormAlert } from "../settings/formBits";

import { useApprovePayment, useRejectPayment } from "./hooks";
import { paymentSourceLabel } from "./labels";

const QUICK_REASONS = ["No money received in our account", "Amount doesn't match", "Screenshot is not clear", "Wrong account"];

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 8);

/**
 * Proof viewer: screenshot, amount entered vs due, approve (full or actual amount) or reject with a
 * reason. Render it with `key={payment.id}` so each proof starts with a fresh form.
 */
export default function ProofReviewModal({ payment, onClose }: { payment: PaymentDTO; onClose: () => void }) {
  const toast = useToast();
  const approve = useApprovePayment();
  const reject = useRejectPayment();
  const [mode, setMode] = useState<"approve" | "reject">("approve");
  const [amount, setAmount] = useState(String(payment.claimedAmount ?? payment.amount));
  const [reason, setReason] = useState("");
  const [imgFailed, setImgFailed] = useState(false);

  const claimed = payment.claimedAmount ?? payment.amount;
  const due = payment.order?.due ?? payment.expectedAmount;
  const received = Number(amount || 0);
  const diff = received - due;
  const busy = approve.isPending || reject.isPending;

  const doApprove = () =>
    approve.mutate(
      { id: payment.id, amount: received },
      {
        onSuccess: (res) => {
          toast.success(res.due > 0 ? `Approved — ${formatRs(res.due)} still due` : res.overpaidBy > 0 ? `Approved — overpaid by ${formatRs(res.overpaidBy)}` : "Approved — order is fully paid");
          onClose();
        },
      }
    );
  const doReject = () =>
    reject.mutate(
      { id: payment.id, reason },
      {
        onSuccess: () => {
          toast.success("Rejected — the customer will see your reason");
          onClose();
        },
      }
    );

  return (
    <Modal
      open
      onClose={onClose}
      dismissible={!busy}
      size="lg"
      title={`Check payment${payment.orderNumber ? ` · ${payment.orderNumber}` : ""}`}
      description={`${payment.customerName ?? "The customer"} says they sent ${formatRs(claimed)} by ${paymentSourceLabel(payment)}.`}
      footer={
        mode === "approve" ? (
          <>
            <Button variant="secondary" onClick={() => setMode("reject")} disabled={busy}>
              Reject
            </Button>
            <Button onClick={doApprove} loading={approve.isPending} disabled={received < 1}>
              Approve {formatRs(received)}
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={() => setMode("approve")} disabled={busy}>
              Back
            </Button>
            <Button variant="danger" onClick={doReject} loading={reject.isPending} disabled={reason.trim().length < 3}>
              Reject payment
            </Button>
          </>
        )
      }
    >
      <div className="grid gap-4 md:grid-cols-[1.1fr_1fr]">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
          {payment.proofUrl && !imgFailed ? (
            <a href={payment.proofUrl} target="_blank" rel="noreferrer" className="group relative block" aria-label="Open screenshot full size">
              {/* eslint-disable-next-line @next/next/no-img-element -- private GridFS file, served by /api/files */}
              <img src={payment.proofUrl} alt="Payment screenshot" className="mx-auto max-h-[42dvh] w-full object-contain md:max-h-[60dvh]" onError={() => setImgFailed(true)} />
              <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg bg-white/90 px-2 py-1 text-xs font-semibold text-slate-700 shadow-sm">
                <ExternalLink size={12} aria-hidden /> Full size
              </span>
            </a>
          ) : (
            <div className="flex h-40 flex-col items-center justify-center gap-2 text-sm text-slate-500">
              <ImageOff size={22} aria-hidden />
              No screenshot
            </div>
          )}
        </div>

        <div className="space-y-4">
          <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
            <div className="flex justify-between gap-3 px-3.5 py-2.5">
              <dt className="text-slate-500">Customer says</dt>
              <dd className="font-semibold text-slate-900">{formatRs(claimed)}</dd>
            </div>
            <div className="flex justify-between gap-3 px-3.5 py-2.5">
              <dt className="text-slate-500">Due on order</dt>
              <dd className="font-semibold text-slate-900">{formatRs(due)}</dd>
            </div>
            {payment.reference && (
              <div className="flex justify-between gap-3 px-3.5 py-2.5">
                <dt className="text-slate-500">Transaction ID</dt>
                <dd className="min-w-0 break-all text-right font-medium text-slate-800">{payment.reference}</dd>
              </div>
            )}
            {payment.senderName && (
              <div className="flex justify-between gap-3 px-3.5 py-2.5">
                <dt className="text-slate-500">Sent by</dt>
                <dd className="text-right font-medium text-slate-800">{payment.senderName}</dd>
              </div>
            )}
            <div className="flex justify-between gap-3 px-3.5 py-2.5">
              <dt className="text-slate-500">Sent</dt>
              <dd className="text-right text-slate-700">{formatDateTime(payment.createdAt)}</dd>
            </div>
          </dl>

          {mode === "approve" ? (
            <>
              <Field label="Amount you received" hint="Check your bank or wallet app and enter what actually arrived." error={fieldErr(approve.error, "amount")}>
                <TextInput inputMode="numeric" prefix="Rs" value={amount ? Number(amount).toLocaleString("en-US") : ""} onChange={(e) => setAmount(digits(e.target.value))} data-autofocus />
              </Field>
              {received > 0 && (
                <p className={cn("rounded-xl px-3.5 py-2.5 text-sm", diff === 0 ? "bg-emerald-50 text-emerald-800" : diff < 0 ? "bg-amber-50 text-amber-900" : "bg-blue-50 text-blue-900")}>
                  {diff === 0 && "Matches the amount due. The order will be marked paid."}
                  {diff < 0 && (
                    <>
                      <Badge tone="amber" className="mr-1.5">Partly paid</Badge>
                      {formatRs(-diff)} will still be due. You can send a reminder from the order.
                    </>
                  )}
                  {diff > 0 && (
                    <>
                      <Badge tone="blue" className="mr-1.5">Overpaid</Badge>
                      {formatRs(diff)} more than due. Return it or keep it as credit.
                    </>
                  )}
                </p>
              )}
              <FormAlert error={approve.error} fields={["amount"]} />
            </>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {QUICK_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReason(r)}
                    className={cn("min-h-9 rounded-full border px-3 text-xs font-semibold transition", reason === r ? "border-red-300 bg-red-50 text-red-700" : "border-slate-200 text-slate-600 hover:bg-slate-50")}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <Field label="Reason" hint="The customer sees this on their payment page." error={fieldErr(reject.error, "reason")}>
                <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} data-autofocus />
              </Field>
              <FormAlert error={reject.error} fields={["reason"]} />
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
