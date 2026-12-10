"use client";

import { ChevronRight, Receipt } from "lucide-react";
import Link from "next/link";

import { EmptyState, StatusBadge } from "@/components/ui";
import type { AdminInvoiceDTO } from "@/services/billing/invoices";

import { formatDate, formatRs } from "./lib";

/** Invoice rows → the invoice page. */
export function InvoiceList({ invoices, showSeller, empty }: { invoices: (AdminInvoiceDTO & { businessName?: string })[]; showSeller?: boolean; empty?: React.ReactNode }) {
  if (!invoices.length) return <>{empty ?? <EmptyState icon={Receipt} title="No invoices yet" description="Invoices are issued on the 1st for the month before." />}</>;
  return (
    <ul className="divide-y divide-slate-100">
      {invoices.map((inv) => (
        <li key={inv.id}>
          <Link href={`/admin/invoices/${inv.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-slate-50 sm:px-5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
              <Receipt size={18} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-slate-900">{showSeller && inv.businessName ? inv.businessName : inv.periodLabel}</span>
              <span className="block truncate text-xs text-slate-500">
                {inv.invoiceNumber}
                {showSeller ? ` · ${inv.periodLabel}` : ""}
                {inv.status === "paid" ? ` · paid ${formatDate(inv.paidAt)}` : inv.dueAt && inv.status !== "void" ? ` · due ${formatDate(inv.dueAt)}` : ""}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <span className="text-sm font-bold tabular-nums text-slate-900">{formatRs(inv.total)}</span>
              <StatusBadge status={inv.status} />
            </span>
            <ChevronRight size={18} className="shrink-0 text-slate-300" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
