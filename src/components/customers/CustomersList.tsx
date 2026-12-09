"use client";

import { Plus, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Pagination,
  ResponsiveTable,
  SearchInput,
  Select,
  Tabs,
  type Column,
  type TabItem,
} from "@/components/ui";
import { displayPhone, formatDate, formatRs } from "@/services/orders/format";
import { CUSTOMER_SEGMENTS, CUSTOMER_SEGMENT_LABELS, type CustomerDTO, type CustomerSegment } from "@/types/customer";

import { useUrlParams } from "../orders/bits";

import CustomerFormModal from "./CustomerFormModal";
import { useCustomers } from "./hooks";
import SegmentBadge from "./SegmentBadge";

const KEYS = ["segment", "status", "search"] as const;
const PAGE_SIZE = 20;

const columns: Column<CustomerDTO>[] = [
  {
    key: "name",
    header: "Customer",
    primary: true,
    cell: (c) => (
      <span className="inline-flex max-w-full items-center gap-2">
        <span className="truncate font-semibold text-slate-900">{c.name}</span>
        {c.isBlocked && (
          <Badge tone="red" className="md:hidden">
            Blocked
          </Badge>
        )}
      </span>
    ),
  },
  { key: "phone", header: "Phone", primary: true, cell: (c) => <span className="whitespace-nowrap text-slate-500 md:text-slate-700">{displayPhone(c.phone) || "—"}</span> },
  { key: "orders", header: "Orders", align: "right", cell: (c) => <span className="tabular-nums">{c.stats.ordersCount}</span> },
  { key: "spent", header: "Spent", align: "right", cell: (c) => <span className="font-semibold tabular-nums text-slate-900">{formatRs(c.stats.totalSpent)}</span> },
  { key: "aov", header: "Avg. order", align: "right", hideOnMobile: true, cell: (c) => (c.stats.averageOrderValue ? formatRs(c.stats.averageOrderValue) : "—") },
  { key: "last", header: "Last order", hideOnMobile: true, cell: (c) => (c.stats.lastOrderAt ? formatDate(c.stats.lastOrderAt) : "—") },
  {
    key: "segment",
    header: "Segment",
    hideOnMobile: true,
    cell: (c) => (
      <span className="inline-flex items-center gap-1.5">
        <SegmentBadge segment={c.segment} />
        {c.isBlocked && <Badge tone="red">Blocked</Badge>}
      </span>
    ),
  },
];

export default function CustomersList() {
  const router = useRouter();
  const { values, page, set } = useUrlParams(KEYS);
  const [adding, setAdding] = useState(false);
  const [searchKey, setSearchKey] = useState(0);
  const segment = (values.segment || "all") as CustomerSegment | "all";
  const status = values.status || "all";

  const query = useCustomers({
    segment: segment === "all" ? undefined : segment,
    status: status === "all" ? undefined : status,
    search: values.search || undefined,
    page,
    limit: PAGE_SIZE,
  });
  const data = query.data;
  const filtered = Boolean(values.search || values.segment || values.status);

  const tabs: TabItem<CustomerSegment | "all">[] = [
    { value: "all", label: "All", count: data?.counts.all },
    ...(["vip", "regular", "new", "at_risk"] as const).filter((s) => CUSTOMER_SEGMENTS.includes(s)).map((s) => ({ value: s, label: CUSTOMER_SEGMENT_LABELS[s], count: data?.counts[s] })),
  ];

  return (
    <>
      <PageHeader
        title="Customers"
        description="Everyone who has ordered from you, with what they've spent."
        actions={
          <Button icon={<Plus size={18} aria-hidden />} onClick={() => setAdding(true)}>
            Add customer
          </Button>
        }
      />

      <Card className="overflow-hidden">
        <div className="px-4 pt-1 sm:px-5">
          <Tabs items={tabs} value={segment} onChange={(v) => set({ segment: v === "all" ? "" : v })} ariaLabel="Customer segment" />
        </div>
        <div className="flex gap-2 px-4 pt-4 sm:px-5">
          <SearchInput key={searchKey} defaultValue={values.search} onSearch={(v) => set({ search: v })} placeholder="Name, phone or email" className="flex-1" />
          <Select
            aria-label="Status"
            value={status}
            onChange={(e) => set({ status: e.target.value === "all" ? "" : e.target.value })}
            className="w-32 sm:w-40"
            options={[
              { value: "all", label: "Everyone" },
              { value: "active", label: "Active" },
              { value: "blocked", label: `Blocked${data?.counts.blocked ? ` (${data.counts.blocked})` : ""}` },
            ]}
          />
        </div>

        <div className="mt-4 border-t border-slate-100">
          <ResponsiveTable
            columns={columns}
            rows={data?.items}
            getRowKey={(c) => c.id}
            onRowClick={(c) => router.push(`/dashboard/customers/${c.id}`)}
            loading={query.isFetching}
            error={query.error}
            onRetry={() => void query.refetch()}
            mobileAside={(c) => <SegmentBadge segment={c.segment} />}
            caption="Customers"
            empty={
              filtered ? (
                <EmptyState
                  icon={Users}
                  title="No customers match"
                  description="Try another search or segment."
                  action={
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setSearchKey((k) => k + 1);
                        set({ segment: "", status: "", search: "" });
                      }}
                    >
                      Show everyone
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={Users}
                  title="No customers yet"
                  description="Customers appear here as soon as they order. You can also add one yourself."
                  action={
                    <Button icon={<Plus size={18} aria-hidden />} onClick={() => setAdding(true)}>
                      Add customer
                    </Button>
                  }
                />
              )
            }
          />
          {data && data.total > 0 && (
            <div className="border-t border-slate-100">
              <Pagination page={data.page} totalPages={data.totalPages} total={data.total} limit={data.limit} onPageChange={(p) => set({ page: p })} />
            </div>
          )}
        </div>
      </Card>

      {adding && <CustomerFormModal open onClose={() => setAdding(false)} onSaved={(c) => router.push(`/dashboard/customers/${c.id}`)} />}
    </>
  );
}
