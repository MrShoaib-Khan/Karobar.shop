"use client";

import { Camera, RotateCcw, ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";

import { Card, CardBody, CardHeader, EmptyState, PageHeader, Pagination, ResponsiveTable, SearchInput, Tabs, type Column, type TabItem } from "@/components/ui";
import { formatDateTime, formatRs } from "@/services/orders/format";
import type { ReturnSummaryDTO, ReturnTab } from "@/types/returns";

import { useUrlParams } from "../orders/bits";

import { ReturnStatusBadge } from "./bits";
import { useReturnList } from "./hooks";
import { RESOLUTION_LABELS, TAB_LABELS, TAB_ORDER, requestTitle } from "./labels";
import { ClaimsList, RefundsList } from "./lists";
import PolicyForm from "./PolicyForm";

type Tab = ReturnTab | "policy";

const columns: Column<ReturnSummaryDTO>[] = [
  {
    key: "order",
    header: "Order",
    primary: true,
    cell: (r) => (
      <span className="font-semibold text-slate-900">
        {r.orderNumber}
        <span className="font-medium text-slate-700"> · {r.customer.name}</span>
      </span>
    ),
  },
  {
    key: "problem",
    header: "Problem",
    primary: true,
    cell: (r) => (
      <span className="text-slate-600">
        {requestTitle(r)} · {r.itemsCount} {r.itemsCount === 1 ? "item" : "items"}
        {r.photosCount > 0 && (
          <span className="ml-1.5 inline-flex items-center gap-0.5 text-xs text-slate-500">
            <Camera size={12} aria-hidden /> {r.photosCount}
          </span>
        )}
      </span>
    ),
  },
  { key: "wants", header: "Wants", hideOnMobile: true, cell: (r) => RESOLUTION_LABELS[r.requestedResolution ?? r.resolution] },
  { key: "value", header: "Value", align: "right", cell: (r) => <span className="font-semibold text-slate-900">{formatRs(r.approvedAmount ?? r.requestedAmount)}</span> },
  { key: "status", header: "Status", cell: (r) => <ReturnStatusBadge status={r.status} waitingForCustomer={r.waitingForCustomer} /> },
  { key: "date", header: "Asked", hideOnMobile: true, cell: (r) => <span className="whitespace-nowrap text-slate-500">{formatDateTime(r.createdAt)}</span> },
];

const EMPTY: Record<Exclude<Tab, "policy" | "refunds">, { title: string; text: string }> = {
  needs_review: { title: "No requests to review", text: "When a customer asks for a return from their tracking link, it shows up here with photos." },
  awaiting_item: { title: "Nothing on the way back", text: "Approved returns wait here until the parcel reaches you." },
  completed: { title: "No finished returns yet", text: "Completed and rejected requests are kept here." },
  disputes: { title: "No disputes", text: "“Parcel not received” reports and requests sent to Karobar support show up here." },
};

export default function ReturnsPage() {
  const router = useRouter();
  const { values, page, set } = useUrlParams(["tab", "search"] as const);
  const tab = (TAB_ORDER.includes(values.tab as Tab) ? values.tab : "needs_review") as Tab;
  const listTab = tab === "policy" || tab === "refunds" ? "needs_review" : tab;
  const q = useReturnList({ tab: listTab, page, search: values.search || undefined });
  const counts = q.data?.counts;

  const items: TabItem<Tab>[] = TAB_ORDER.map((t) => ({ value: t, label: TAB_LABELS[t], count: t === "policy" || t === "completed" ? undefined : counts?.[t] }));
  const showRequests = tab !== "policy" && tab !== "refunds";

  return (
    <>
      <PageHeader title="Returns" description="Return requests, refunds you owe and courier problems — all in one place." />
      <Card>
        <CardBody className="space-y-4">
          <Tabs items={items} value={tab} onChange={(t) => set({ tab: t === "needs_review" ? undefined : t, search: undefined })} ariaLabel="Returns sections" />

          {showRequests && (
            <>
              <SearchInput defaultValue={values.search} onSearch={(v) => set({ search: v })} placeholder="Search by order number or customer" ariaLabel="Search returns" className="sm:max-w-sm" />
              <ResponsiveTable
                columns={columns}
                rows={q.data?.items}
                getRowKey={(r) => r.id}
                onRowClick={(r) => router.push(`/dashboard/returns/${r.id}`)}
                loading={q.isLoading}
                error={q.error}
                onRetry={() => void q.refetch()}
                empty={
                  <EmptyState
                    icon={tab === "disputes" ? ShieldAlert : RotateCcw}
                    title={values.search ? "No matches" : EMPTY[listTab].title}
                    description={values.search ? `Nothing matches “${values.search}”.` : EMPTY[listTab].text}
                  />
                }
                caption="Return requests"
              />
              {q.data && <Pagination page={q.data.page} totalPages={q.data.totalPages} total={q.data.total} limit={q.data.limit} onPageChange={(p) => set({ page: p })} />}
            </>
          )}

          {tab === "refunds" && <RefundsList />}
          {tab === "policy" && <PolicyForm />}
        </CardBody>
      </Card>

      {tab === "disputes" && (
        <Card className="mt-4">
          <CardHeader title="Courier claims" description="Lost, damaged or “delivered but not received” parcels. Couriers pay back up to the declared value." />
          <CardBody>
            <ClaimsList />
          </CardBody>
        </Card>
      )}
    </>
  );
}
