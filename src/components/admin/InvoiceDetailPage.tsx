"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { Button, Card, CardBody, CardHeader, ErrorState, SkeletonText, StatusBadge } from "@/components/ui";
import { apiGet } from "@/lib/fetcher";
import type { AdminInvoiceDTO } from "@/services/billing/invoices";
import { paymentMethodLabel, planSummary } from "@/services/billing/labels";
import type { PaymentInstructions } from "@/services/billing/payment-info";

import { PaymentDialog, ReasonDialog } from "./dialogs";
import { HowToPay } from "./HowToPay";
import { displayPhone, formatDate, formatRs } from "./lib";
import { WhatsAppButton } from "./share";

type InvoiceDetail = AdminInvoiceDTO & {
  seller: { id: string; businessName: string; fullName: string; phone: string; email: string | null; city: string; address: string } | null;
  howToPay: PaymentInstructions;
};

export default function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [dialog, setDialog] = useState<null | "pay" | "void">(null);
  const q = useQuery({ queryKey: ["admin", "invoice", id], queryFn: () => apiGet<InvoiceDetail>(`/api/admin/invoices/${id}`) });
  const back = (
    <Link href="/admin/billing" className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-slate-800 print:hidden">
      <ArrowLeft size={15} aria-hidden /> Invoices
    </Link>
  );
  if (q.isLoading) return <Card className="p-5"><SkeletonText lines={8} /></Card>;
  if (q.error || !q.data) return <Card><ErrorState onRetry={() => void q.refetch()} /></Card>;
  const inv = q.data;
  const seller = inv.seller;
  const waText = `Assalam o Alaikum! Your Karobar.shop invoice ${inv.invoiceNumber} for ${inv.periodLabel} is ${formatRs(inv.balance)}${inv.dueAt ? `, due ${formatDate(inv.dueAt)}` : ""}. You can see it in Settings → Plan & billing. Shukriya!`;

  return (
    <>
      <div className="mb-3 text-sm">{back}</div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between print:hidden">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            {inv.invoiceNumber} <StatusBadge status={inv.status} />
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {seller ? (
              <Link href={`/admin/sellers/${seller.id}`} className="font-medium text-emerald-700 hover:underline">
                {seller.businessName}
              </Link>
            ) : null}{" "}
            · {inv.periodLabel}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 [&>*]:flex-1 sm:[&>*]:flex-none">
          {inv.balance > 0 && <Button onClick={() => setDialog("pay")}>Record payment</Button>}
          {seller && inv.balance > 0 && <WhatsAppButton href={`https://wa.me/${seller.phone.replace(/\D/g, "")}?text=${encodeURIComponent(waText)}`} label="Remind" />}
          <Button variant="secondary" icon={<Printer size={16} aria-hidden />} onClick={() => window.print()}>
            Print
          </Button>
          {inv.status !== "void" && inv.amountPaid === 0 && (
            <Button variant="ghost" className="text-red-600 hover:bg-red-50" onClick={() => setDialog("void")}>
              Void
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardBody className="space-y-6 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 text-white">
                  <ShoppingBag size={20} aria-hidden />
                </span>
                <div>
                  <p className="font-extrabold text-slate-900">
                    Karobar<span className="text-emerald-600">.shop</span>
                  </p>
                  <p className="text-xs text-slate-500">Invoice {inv.invoiceNumber}</p>
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
                <dt className="text-slate-500">Period</dt>
                <dd className="text-right font-medium">{inv.periodLabel}</dd>
                <dt className="text-slate-500">Issued</dt>
                <dd className="text-right font-medium">{formatDate(inv.issuedAt)}</dd>
                <dt className="text-slate-500">Due</dt>
                <dd className="text-right font-medium">{formatDate(inv.dueAt)}</dd>
              </dl>
            </div>
            {seller && (
              <div className="text-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Bill to</p>
                <p className="mt-1 font-bold text-slate-900">{seller.businessName}</p>
                <p className="text-slate-600">{[seller.fullName, displayPhone(seller.phone), seller.email].filter(Boolean).join(" · ")}</p>
                {(seller.address || seller.city) && <p className="text-slate-600">{[seller.address, seller.city].filter(Boolean).join(", ")}</p>}
              </div>
            )}
            <div>
              <div className="flex justify-between border-b border-slate-200 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                <span>Description</span>
                <span>Amount</span>
              </div>
              <ul className="divide-y divide-slate-100">
                {inv.lines.map((l, i) => (
                  <li key={i} className="flex items-start justify-between gap-4 py-3 text-sm">
                    <span className="min-w-0 text-slate-700">{l.description}</span>
                    <span className="shrink-0 font-semibold tabular-nums text-slate-900">{formatRs(l.amount)}</span>
                  </li>
                ))}
              </ul>
              <dl className="ml-auto mt-2 max-w-xs space-y-1.5 border-t border-slate-200 pt-3 text-sm">
                <div className="flex justify-between">
                  <dt className="font-bold text-slate-900">Total</dt>
                  <dd className="font-bold tabular-nums">{formatRs(inv.total)}</dd>
                </div>
                {inv.amountPaid > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <dt>Paid</dt>
                    <dd className="tabular-nums">−{formatRs(inv.amountPaid)}</dd>
                  </div>
                )}
                <div className="flex justify-between text-base">
                  <dt className="font-extrabold text-slate-900">Balance due</dt>
                  <dd className="font-extrabold tabular-nums">{formatRs(inv.balance)}</dd>
                </div>
              </dl>
            </div>
            {inv.status === "void" && <p className="rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-600">Voided {formatDate(inv.voidedAt)}{inv.voidReason ? ` — ${inv.voidReason}` : ""}</p>}
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">How to pay</p>
              <HowToPay info={inv.howToPay} reference={inv.invoiceNumber} adminHint />
            </div>
          </CardBody>
        </Card>

        <div className="space-y-4 print:hidden">
          <Card>
            <CardHeader title="Payments" />
            <CardBody>
              {inv.payments.length === 0 ? (
                <p className="text-sm text-slate-500">No payments yet.</p>
              ) : (
                <ul className="space-y-2.5 text-sm">
                  {inv.payments.map((p, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span>
                        <span className="block font-semibold text-slate-900">{paymentMethodLabel(p.method)}</span>
                        <span className="text-xs text-slate-500">
                          {formatDate(p.at)}
                          {p.reference ? ` · ${p.reference}` : ""}
                        </span>
                      </span>
                      <span className="font-bold tabular-nums text-emerald-700">{formatRs(p.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
          {inv.usage && (
            <Card>
              <CardHeader title="Behind this invoice" description="Only you see this" />
              <CardBody>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  {[
                    ["Delivered orders", inv.usage.deliveredOrders],
                    ["Delivered value", formatRs(inv.usage.deliveredValue)],
                    ["Free orders", inv.usage.freeOrders],
                    ["Commission base", formatRs(inv.usage.commissionBase)],
                    ["AI-booked orders", inv.usage.aiOrders],
                    ["Parcels", inv.usage.shipments],
                  ].map(([k, v]) => (
                    <div key={k as string}>
                      <dt className="text-xs text-slate-500">{k}</dt>
                      <dd className="font-bold text-slate-900">{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                  Shipping margin earned: <strong>{formatRs(inv.usage.shippingMargin)}</strong> (already in parcel prices, not billed)
                </p>
                {inv.planSnapshot && <p className="mt-2 text-xs text-slate-500">Plan: {planSummary(inv.planSnapshot, { showMarkup: true })}</p>}
              </CardBody>
            </Card>
          )}
        </div>
      </div>
      {dialog === "pay" && <PaymentDialog open onClose={() => setDialog(null)} url={`/api/admin/invoices/${inv.id}/pay`} title={`Payment for ${inv.invoiceNumber}`} amountDue={inv.balance} askAmount />}
      <ReasonDialog
        open={dialog === "void"}
        onClose={() => setDialog(null)}
        title={`Void ${inv.invoiceNumber}?`}
        description="The seller no longer owes it. Manual charges on it go back to pending and land on the next invoice."
        url={`/api/admin/invoices/${inv.id}/void`}
        confirmLabel="Void invoice"
        success="Invoice voided"
        tone="danger"
        placeholder="e.g. Wrong commission rate — reissuing"
      />
    </>
  );
}
