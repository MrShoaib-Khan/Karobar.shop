"use client";

import { HandCoins, MoreHorizontal, Repeat } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Badge, ConfirmDialog, EmptyState, StatusBadge } from "@/components/ui";
import { cn } from "@/lib/cn";
import { paymentMethodLabel } from "@/services/billing/labels";
import type { ChargeDTO } from "@/services/billing/charges";

import { PaymentDialog, ReasonDialog, useAdminAction } from "./dialogs";
import { formatDate, formatRs } from "./lib";

type Row = ChargeDTO & { businessName?: string };

function RowMenu({ items }: { items: { label: string; onClick: () => void; danger?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  if (!items.length) return null;
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label="More actions" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100">
        <MoreHorizontal size={18} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-11 z-20 w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-pop">
          {items.map((it) => (
            <button
              key={it.label}
              role="menuitem"
              type="button"
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
              className={cn("flex min-h-10 w-full items-center rounded-lg px-3 text-left text-sm", it.danger ? "text-red-600 hover:bg-red-50" : "text-slate-700 hover:bg-slate-50")}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Charges with Mark paid / Waive / Cancel / Stop repeating. */
export function ChargeList({ charges, showSeller }: { charges: Row[]; showSeller?: boolean }) {
  const [pay, setPay] = useState<Row | null>(null);
  const [waive, setWaive] = useState<Row | null>(null);
  const [cancel, setCancel] = useState<Row | null>(null);
  const cancelM = useAdminAction<object>(() => `/api/admin/charges/${cancel?.id}/cancel`, "Charge cancelled", () => setCancel(null));
  const stopId = useRef<string | null>(null);
  const stopM = useAdminAction<object>(() => `/api/admin/charges/${stopId.current}/stop`, "Stopped repeating");

  if (!charges.length) return <EmptyState icon={HandCoins} title="No charges" description="Add a one-off or monthly charge when you agree something extra." />;

  return (
    <>
      <ul className="divide-y divide-slate-100">
        {charges.map((c) => {
          const open = c.status === "pending" && !c.invoiceId;
          return (
            <li key={c.id} className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-slate-900">{c.description}</span>
                  {c.frequency === "monthly" && (
                    <Badge tone={c.repeating ? "teal" : "gray"}>
                      <Repeat size={11} aria-hidden /> {c.periodLabel ?? "Monthly"}
                    </Badge>
                  )}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {showSeller && c.businessName && (
                    <>
                      <Link href={`/admin/sellers/${c.sellerId}`} className="font-medium text-emerald-700 hover:underline">
                        {c.businessName}
                      </Link>
                      {" · "}
                    </>
                  )}
                  {c.status === "paid"
                    ? `Paid ${formatDate(c.paidAt)} · ${paymentMethodLabel(c.method)}${c.reference ? ` · ${c.reference}` : ""}`
                    : c.status === "waived"
                      ? `Waived${c.waivedReason ? ` — ${c.waivedReason}` : ""}`
                      : c.invoiceId && c.status === "pending"
                        ? <Link href={`/admin/invoices/${c.invoiceId}`} className="underline decoration-slate-300 hover:text-slate-800">Billed on an invoice</Link>
                        : c.dueDate
                          ? `Due ${formatDate(c.dueDate)}`
                          : `Added ${formatDate(c.createdAt)}`}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="font-bold tabular-nums text-slate-900">{formatRs(c.amount)}</span>
                {c.overdue ? <StatusBadge status="overdue" /> : c.status === "pending" && c.invoiceId ? <Badge tone="blue">On invoice</Badge> : <StatusBadge status={c.status} />}
              </div>
              <div className="-mr-2 flex shrink-0 items-center">
                {open && (
                  <button type="button" onClick={() => setPay(c)} className="hidden h-10 items-center rounded-xl px-3 text-xs font-bold text-emerald-700 hover:bg-emerald-50 sm:inline-flex">
                    Mark paid
                  </button>
                )}
                <RowMenu
                  items={[
                    ...(open ? [{ label: "Mark as paid", onClick: () => setPay(c) }, { label: "Waive", onClick: () => setWaive(c) }, { label: "Cancel charge", onClick: () => setCancel(c), danger: true }] : []),
                    ...(c.repeating
                      ? [
                          {
                            label: "Stop repeating",
                            onClick: () => {
                              stopId.current = c.id;
                              stopM.mutate({});
                            },
                          },
                        ]
                      : []),
                  ]}
                />
              </div>
            </li>
          );
        })}
      </ul>
      {pay && <PaymentDialog open onClose={() => setPay(null)} url={`/api/admin/charges/${pay.id}/pay`} title={`${pay.description} — mark as paid`} amountDue={pay.amount} />}
      {waive && (
        <ReasonDialog
          open
          onClose={() => setWaive(null)}
          title={`Waive ${formatRs(waive.amount)}?`}
          description={`${waive.description} won't be billed.`}
          url={`/api/admin/charges/${waive.id}/waive`}
          confirmLabel="Waive charge"
          success="Charge waived"
          placeholder="e.g. Goodwill for the late courier"
        />
      )}
      <ConfirmDialog
        open={Boolean(cancel)}
        tone="danger"
        title="Cancel this charge?"
        description={cancel ? `${cancel.description} (${formatRs(cancel.amount)}) is removed.${cancel.frequency === "monthly" ? " It also stops repeating." : ""}` : undefined}
        confirmLabel="Cancel charge"
        cancelLabel="Keep it"
        loading={cancelM.isPending}
        onConfirm={() => cancelM.mutate({})}
        onCancel={() => setCancel(null)}
      />
    </>
  );
}
