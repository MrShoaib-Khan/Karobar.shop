"use client";

import { Download, Plus, ShoppingBag, SlidersHorizontal, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Field,
  PageHeader,
  Pagination,
  ResponsiveTable,
  SearchInput,
  Select,
  StatusBadge,
  Tabs,
  TextInput,
  buttonClasses,
  type Column,
  type TabItem,
} from "@/components/ui";
import { ORDER_CHANNELS, ORDER_CHANNEL_LABELS } from "@/constants/channels";
import { ORDER_STATUSES, type OrderStatus } from "@/constants/orders";
import { offeredMethods, PAYMENT_METHOD_LABELS, PAYMENT_METHODS, PAYMENT_STATUS_LABELS, PAYMENT_STATUSES } from "@/constants/payments";
import { cn } from "@/lib/cn";
import { displayPhone, formatDateTime, formatRs } from "@/services/orders/format";
import type { OrderSummaryDTO } from "@/types/order";

import { useUrlParams } from "./bits";
import { exportUrl, useOrders } from "./hooks";
import { PAYMENT_SHORT } from "./labels";

const FILTER_KEYS = ["status", "search", "from", "to", "channel", "paymentMethod", "paymentStatus"] as const;
const PAGE_SIZE = 20;

const TAB_LABELS: Record<OrderStatus | "all", string> = {
  all: "All",
  pending: "Pending",
  confirmed: "Confirmed",
  processing: "Processing",
  shipped: "Shipped",
  delivered: "Delivered",
  return_initiated: "Return started",
  returned: "Returned",
  cancelled: "Cancelled",
};
const TAB_ORDER: (OrderStatus | "all")[] = ["all", "pending", "confirmed", "processing", "shipped", "delivered", "return_initiated", "returned", "cancelled"];

const columns: Column<OrderSummaryDTO>[] = [
  {
    key: "order",
    header: "Order",
    primary: true,
    cell: (o) => (
      <span className="font-semibold text-slate-900">
        {o.orderNumber}
        <span className="font-medium text-slate-700 md:hidden"> · {o.customer.name}</span>
      </span>
    ),
  },
  { key: "date", header: "Date", primary: true, cell: (o) => <span className="whitespace-nowrap text-slate-500 md:text-slate-600">{formatDateTime(o.createdAt)}</span> },
  {
    key: "customer",
    header: "Customer",
    hideOnMobile: true,
    cell: (o) => (
      <div className="min-w-0">
        <p className="truncate font-medium text-slate-900">{o.customer.name}</p>
        <p className="truncate text-xs text-slate-500">
          {displayPhone(o.customer.phone)}
          {o.city ? ` · ${o.city}` : ""}
        </p>
      </div>
    ),
  },
  { key: "items", header: "Items", hideOnMobile: true, cell: (o) => `${o.itemsCount} ${o.itemsCount === 1 ? "item" : "items"}` },
  { key: "total", header: "Total", align: "right", cell: (o) => <span className="font-semibold text-slate-900">{formatRs(o.total)}</span> },
  {
    key: "payment",
    header: "Payment",
    cell: (o) => (
      <span className="inline-flex flex-wrap items-center gap-x-1.5">
        <span className="text-slate-700">{PAYMENT_SHORT[o.paymentMethod]}</span>
        <span className={cn("items-center gap-1.5", o.paymentStatus === "unpaid" ? "hidden md:inline-flex" : "inline-flex")}>
          <span className="text-slate-300">·</span>
          <span className={cn("text-xs font-semibold", o.paymentStatus === "paid" ? "text-emerald-700" : "text-slate-500")}>
            {PAYMENT_STATUS_LABELS[o.paymentStatus]}
          </span>
        </span>
      </span>
    ),
  },
  { key: "channel", header: "From", hideOnMobile: true, cell: (o) => ORDER_CHANNEL_LABELS[o.channel] },
  {
    key: "status",
    header: "Status",
    hideOnMobile: true,
    cell: (o) => <StatusBadge status={o.status} />,
  },
];

export default function OrdersList() {
  const router = useRouter();
  const { values, page, set } = useUrlParams(FILTER_KEYS);
  const status = (values.status || "all") as OrderStatus | "all";
  const activeFilters = [values.from, values.to, values.channel, values.paymentMethod, values.paymentStatus].filter(Boolean).length;
  const [showFilters, setShowFilters] = useState(activeFilters > 0);
  // Remounts the (uncontrolled) search box when everything is cleared from outside it.
  const [searchKey, setSearchKey] = useState(0);

  const params = {
    status: status === "all" ? undefined : status,
    search: values.search || undefined,
    from: values.from || undefined,
    to: values.to || undefined,
    channel: values.channel || undefined,
    paymentMethod: values.paymentMethod || undefined,
    paymentStatus: values.paymentStatus || undefined,
    page,
    limit: PAGE_SIZE,
  };
  const query = useOrders(params);
  const data = query.data;
  const filtered = Boolean(params.search || activeFilters || params.status);

  const tabs: TabItem<OrderStatus | "all">[] = TAB_ORDER.filter((s) => s === "all" || ORDER_STATUSES.includes(s)).map((s) => ({
    value: s,
    label: TAB_LABELS[s],
    count: data?.counts[s],
  }));

  const clearFilters = () => set({ from: "", to: "", channel: "", paymentMethod: "", paymentStatus: "" });

  return (
    <>
      <PageHeader
        title="Orders"
        description="Confirm, pack and send every order. Tap an order to see details."
        actions={
          <>
            <a href={exportUrl(params)} className={buttonClasses("secondary", "md")} download>
              <Download size={16} aria-hidden />
              Export
            </a>
            <ButtonLink href="/dashboard/orders/new" icon={<Plus size={18} aria-hidden />}>
              New order
            </ButtonLink>
          </>
        }
      />

      <Card className="overflow-hidden">
        <div className="px-4 pt-1 sm:px-5">
          <Tabs items={tabs} value={status} onChange={(v) => set({ status: v === "all" ? "" : v })} ariaLabel="Order status" />
        </div>

        <div className="flex gap-2 px-4 pt-4 sm:px-5">
          <SearchInput
            key={searchKey}
            defaultValue={values.search}
            onSearch={(v) => set({ search: v })}
            placeholder="Search orders"
            ariaLabel="Search orders by number, customer name or phone"
            className="flex-1"
          />
          <Button
            variant="secondary"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            aria-controls="order-filters"
            icon={<SlidersHorizontal size={16} aria-hidden />}
            className="shrink-0 px-3 sm:px-4"
          >
            <span className="hidden sm:inline">Filters</span>
            {activeFilters > 0 && <span className="rounded-full bg-emerald-600 px-1.5 text-[11px] font-bold text-white">{activeFilters}</span>}
          </Button>
        </div>

        {showFilters && (
          <div id="order-filters" className="grid grid-cols-2 gap-3 px-4 pt-4 sm:px-5 lg:grid-cols-6">
            <Field label="From">
              <TextInput type="date" value={values.from} max={values.to || undefined} onChange={(e) => set({ from: e.target.value })} />
            </Field>
            <Field label="To">
              <TextInput type="date" value={values.to} min={values.from || undefined} onChange={(e) => set({ to: e.target.value })} />
            </Field>
            <Field label="Channel">
              <Select
                value={values.channel}
                onChange={(e) => set({ channel: e.target.value })}
                options={[{ value: "", label: "All channels" }, ...ORDER_CHANNELS.map((c) => ({ value: c, label: ORDER_CHANNEL_LABELS[c] }))]}
              />
            </Field>
            <Field label="Payment method">
              <Select
                value={values.paymentMethod}
                onChange={(e) => set({ paymentMethod: e.target.value })}
                options={[{ value: "", label: "All methods" }, ...offeredMethods(PAYMENT_METHODS).map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))]}
              />
            </Field>
            <Field label="Payment status" className="col-span-2 sm:col-span-1">
              <Select
                value={values.paymentStatus}
                onChange={(e) => set({ paymentStatus: e.target.value })}
                options={[{ value: "", label: "Any status" }, ...PAYMENT_STATUSES.map((m) => ({ value: m, label: PAYMENT_STATUS_LABELS[m] }))]}
              />
            </Field>
            <div className="col-span-2 flex items-end sm:col-span-1">
              <Button variant="ghost" onClick={clearFilters} disabled={!activeFilters} icon={<X size={16} aria-hidden />} fullWidth>
                Clear filters
              </Button>
            </div>
          </div>
        )}

        <div className="mt-4 border-t border-slate-100">
          <ResponsiveTable
            columns={columns}
            rows={data?.items}
            getRowKey={(o) => o.id}
            onRowClick={(o) => router.push(`/dashboard/orders/${o.id}`)}
            loading={query.isFetching}
            error={query.error}
            onRetry={() => void query.refetch()}
            mobileAside={(o) => <StatusBadge status={o.status} />}
            caption="Orders"
            empty={
              params.status && !params.search && !activeFilters ? (
                <EmptyState
                  icon={ShoppingBag}
                  title={`No ${TAB_LABELS[status].toLowerCase()} orders`}
                  description="Orders show up here when they reach this step."
                />
              ) : filtered ? (
                <EmptyState
                  icon={ShoppingBag}
                  title="No orders match"
                  description="Try another search or clear the filters."
                  action={
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setSearchKey((k) => k + 1);
                        set({ status: "", search: "", from: "", to: "", channel: "", paymentMethod: "", paymentStatus: "" });
                      }}
                    >
                      Show all orders
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={ShoppingBag}
                  title="No orders yet"
                  description="Orders from WhatsApp, Instagram and the ones you add yourself show up here."
                  action={
                    <ButtonLink href="/dashboard/orders/new" icon={<Plus size={18} aria-hidden />}>
                      Add your first order
                    </ButtonLink>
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
    </>
  );
}
