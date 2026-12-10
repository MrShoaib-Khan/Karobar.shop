"use client";

import { AlertTriangle, Banknote, Flag, Link2, Scissors, Truck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button, Card, CardBody, CardHeader, Checkbox, ConfirmDialog, Field, SkeletonText, TextInput, useToast } from "@/components/ui";
import { ReturnStatusBadge, RiskBadge } from "@/components/returns/bits";
import { useMarkFake, useOrderReturns } from "@/components/returns/hooks";
import { RESOLUTION_LABELS, requestTitle } from "@/components/returns/labels";
import { ClaimRow, RefundRow } from "@/components/returns/lists";
import { NewClaimModal, PartialCancelModal, RefundModal } from "@/components/returns/modals";
import { isApiError } from "@/lib/fetcher";
import { formatDateTime, formatRs } from "@/services/orders/format";
import type { OrderDTO } from "@/types/order";

/**
 * Returns section of the order detail screen (Phase 3C): return requests, refunds, courier
 * claims and the customer's risk, with "Refund", "Cancel some items", "Report a courier problem".
 * Keep the signature: OrderDetail renders <ReturnsPanel order={order} />.
 */
export default function ReturnsPanel({ order }: { order: OrderDTO }) {
  const toast = useToast();
  const q = useOrderReturns(order.id);
  const fake = useMarkFake(order.id);
  const [dialog, setDialog] = useState<"refund" | "partial" | "claim" | "fake" | null>(null);
  const [block, setBlock] = useState(false);
  const [fakeReason, setFakeReason] = useState("");

  if (q.isLoading) {
    return (
      <Card>
        <CardHeader title="Returns & refunds" />
        <CardBody>
          <SkeletonText lines={3} />
        </CardBody>
      </Card>
    );
  }
  if (!q.data) return null;
  const d = q.data;
  const risk = d.risk;
  const nothing = !d.requests.length && !d.refunds.length && !d.claims.length;

  const copyLink = async () => {
    const url = `${window.location.origin}${d.trackUrl}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Tracking link copied — send it to the customer");
    } catch {
      window.prompt("Copy the tracking link", url);
    }
  };

  const toggleFake = () =>
    fake.mutate(
      d.markedFake ? { fake: false } : { fake: true, block, reason: fakeReason || undefined },
      {
        onSuccess: () => {
          toast.success(d.markedFake ? "Fake-order mark removed" : block ? "Marked fake and customer blocked" : "Marked as fake order");
          setDialog(null);
        },
        onError: (e) => toast.error(isApiError(e) ? e.message : "Couldn't update"),
      }
    );

  return (
    <Card>
      <CardHeader title="Returns & refunds" description={d.paid > 0 ? `Customer paid ${formatRs(d.paid)} · ${formatRs(d.refundable)} can be refunded` : "Nothing paid yet"} action={risk ? <RiskBadge risk={risk} /> : undefined} />
      <CardBody className="space-y-4">
        {risk && risk.level !== "low" && (
          <div role="alert" className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 text-sm ${risk.level === "high" ? "border-red-200 bg-red-50 text-red-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
            <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden />
            <p>
              <span className="font-semibold">{risk.level === "high" ? "Risky customer." : "Watch this customer."}</span>{" "}
              {risk.reasons
                .filter((r) => r.points > 0)
                .slice(0, 3)
                .map((r) => r.label)
                .join(" · ")}
              {risk.level === "high" && order.paymentMethod === "cod" ? ". Call to confirm before sending, or ask for advance payment." : "."}
            </p>
          </div>
        )}
        {d.markedFake && <p className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">You marked this as a fake order.</p>}

        {d.requests.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {d.requests.map((r) => (
              <li key={r.id}>
                <Link href={`/dashboard/returns/${r.id}`} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 hover:bg-slate-50">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900">{requestTitle(r)}</span>
                    <span className="block text-xs text-slate-500">
                      {r.itemsCount} {r.itemsCount === 1 ? "item" : "items"} · wants {RESOLUTION_LABELS[r.requestedResolution ?? r.resolution].toLowerCase()} · {formatDateTime(r.createdAt)}
                    </span>
                  </span>
                  <ReturnStatusBadge status={r.status} waitingForCustomer={r.waitingForCustomer} />
                </Link>
              </li>
            ))}
          </ul>
        )}

        {d.refunds.length > 0 && (
          <div className="-mx-4 border-t border-slate-100 sm:-mx-5">
            <ul className="divide-y divide-slate-100">
              {d.refunds.map((r) => (
                <RefundRow key={r.id} refund={r} showOrder={false} />
              ))}
            </ul>
          </div>
        )}

        {d.claims.length > 0 && (
          <div className="-mx-4 border-t border-slate-100 sm:-mx-5">
            <ul className="divide-y divide-slate-100">
              {d.claims.map((c) => (
                <ClaimRow key={c.id} claim={c} showOrder={false} />
              ))}
            </ul>
          </div>
        )}

        {nothing && <p className="text-sm text-slate-500">No returns, refunds or courier problems. The customer can ask for a return from their tracking link after delivery.</p>}

        <div className="flex flex-wrap gap-2 [&>button]:flex-1 sm:[&>button]:flex-none">
          {d.refundable > 0 && (
            <Button variant="secondary" icon={<Banknote size={16} aria-hidden />} onClick={() => setDialog("refund")}>
              Refund
            </Button>
          )}
          {d.canPartialCancel && (
            <Button variant="secondary" icon={<Scissors size={16} aria-hidden />} onClick={() => setDialog("partial")}>
              Cancel some items
            </Button>
          )}
          {d.canReportCourierProblem && (
            <Button variant="secondary" icon={<Truck size={16} aria-hidden />} onClick={() => setDialog("claim")}>
              Report a courier problem
            </Button>
          )}
          <Button variant="ghost" icon={<Link2 size={16} aria-hidden />} onClick={() => void copyLink()}>
            Copy tracking link
          </Button>
          <Button variant="ghost" icon={<Flag size={16} aria-hidden />} onClick={() => setDialog("fake")}>
            {d.markedFake ? "Not a fake order" : "Mark as fake order"}
          </Button>
        </div>
      </CardBody>

      {dialog === "refund" && <RefundModal order={order} refundable={d.refundable} onClose={() => setDialog(null)} />}
      {dialog === "partial" && <PartialCancelModal order={order} onClose={() => setDialog(null)} />}
      {dialog === "claim" && <NewClaimModal order={order} onClose={() => setDialog(null)} />}
      <ConfirmDialog
        open={dialog === "fake"}
        tone={d.markedFake ? "primary" : "danger"}
        title={d.markedFake ? "Remove the fake-order mark?" : "Mark as a fake order?"}
        description={d.markedFake ? "The customer's risk score goes back down." : "Fake / no-show orders raise the customer's risk score. Repeat offenders can be blocked."}
        confirmLabel={d.markedFake ? "Remove mark" : "Mark as fake"}
        loading={fake.isPending}
        onConfirm={toggleFake}
        onCancel={() => setDialog(null)}
      >
        {!d.markedFake && (
          <div className="space-y-2">
            <Field label="What happened?" hint="Optional — e.g. phone switched off, wrong address">
              <TextInput value={fakeReason} onChange={(e) => setFakeReason(e.target.value)} maxLength={300} />
            </Field>
            {!risk?.isBlocked && <Checkbox label="Also block this customer" description="They can't place new orders until you unblock them." checked={block} onChange={(e) => setBlock(e.target.checked)} />}
          </div>
        )}
      </ConfirmDialog>
    </Card>
  );
}
