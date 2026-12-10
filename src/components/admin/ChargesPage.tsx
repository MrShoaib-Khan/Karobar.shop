"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";

import { useUrlParams } from "@/components/orders/bits";
import { Button, Card, ErrorState, PageHeader, Pagination, SkeletonList, Tabs, type TabItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import { apiGet } from "@/lib/fetcher";
import type { Paginated } from "@/lib/api";
import type { ChargeDTO } from "@/services/billing/charges";

import { ChargeList } from "./ChargeList";
import { AddChargeDialog } from "./dialogs";
import { formatRs } from "./lib";

type Status = "pending" | "overdue" | "repeating" | "paid" | "waived" | "cancelled" | "all";
type ChargesResponse = Paginated<ChargeDTO & { businessName: string }> & { pending: { count: number; amount: number } };

export default function ChargesPage() {
  const { values, page, set } = useUrlParams(["status"] as const);
  const status = (values.status || "pending") as Status;
  const [adding, setAdding] = useState(false);
  const params = { status, page, limit: 25 };
  const q = useQuery({ queryKey: ["admin", "charges", params], queryFn: () => apiGet<ChargesResponse>("/api/admin/charges", params), placeholderData: (p) => p });
  const tabs: TabItem<Status>[] = [
    { value: "pending", label: "To collect", count: q.data?.pending.count },
    { value: "overdue", label: "Past due" },
    { value: "repeating", label: "Monthly" },
    { value: "paid", label: "Paid" },
    { value: "waived", label: "Waived" },
    { value: "cancelled", label: "Cancelled" },
    { value: "all", label: "All" },
  ];
  return (
    <>
      <PageHeader
        title="Charges"
        description={q.data ? `${formatRs(q.data.pending.amount)} to collect. Charges go on the seller's next invoice, or mark them paid when they pay you directly.` : "Charge sellers for anything extra — one-off or every month."}
        actions={
          <Button icon={<Plus size={17} aria-hidden />} onClick={() => setAdding(true)}>
            Add a charge
          </Button>
        }
      />
      <Card>
        <div className="border-b border-slate-100 px-4 pb-3 pt-3 sm:px-5">
          <Tabs<Status> items={tabs} value={status} onChange={(v) => set({ status: v === "pending" ? "" : v })} ariaLabel="Charge status" />
        </div>
        {q.isLoading ? (
          <SkeletonList rows={5} />
        ) : q.error && !q.data ? (
          <ErrorState onRetry={() => void q.refetch()} />
        ) : (
          <div className={cn(q.isFetching && "opacity-70")}>
            <ChargeList charges={q.data?.items ?? []} showSeller />
            {q.data && <Pagination page={q.data.page} totalPages={q.data.totalPages} total={q.data.total} limit={q.data.limit} onPageChange={(p) => set({ page: p })} className="border-t border-slate-100" />}
          </div>
        )}
      </Card>
      {adding && <AddChargeDialog open onClose={() => setAdding(false)} />}
    </>
  );
}
