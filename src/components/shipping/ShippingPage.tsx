"use client";

import { AlertTriangle, Calculator, ChevronRight, PackageCheck, Printer, Settings, Truck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useUrlParams } from "@/components/orders/bits";
import { Badge, Button, ButtonLink, Card, EmptyState, ErrorState, PageHeader, Pagination, SearchInput, SkeletonList, StatusBadge, Tabs, buttonClasses, useToast, type TabItem } from "@/components/ui";
import { isApiError } from "@/lib/fetcher";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime, formatRs } from "@/services/orders/format";

import { BookingSheet } from "./BookingSheet";
import { eventLabel, formatKg } from "./format";
import { useBulkBook, useOrderShipping, usePickup, useShippingList } from "./hooks";
import { FailedDeliveryActions } from "./ShipmentActions";
import type { ShipmentDTO, ShippingTab, ToBookRowDTO } from "./types";

const TABS: { value: ShippingTab; label: string }[] = [
  { value: "to_book", label: "To book" },
  { value: "booked", label: "Awaiting pickup" },
  { value: "in_transit", label: "On the way" },
  { value: "problems", label: "Problems" },
  { value: "delivered", label: "Done" },
];

const EMPTY: Record<ShippingTab, { title: string; description: string }> = {
  to_book: { title: "Nothing to book", description: "Confirmed orders waiting for a courier show up here." },
  booked: { title: "No parcels waiting for pickup", description: "Book a courier for your confirmed orders first." },
  in_transit: { title: "No parcels on the way", description: "Parcels appear here once the courier picks them up." },
  problems: { title: "No problems", description: "Failed deliveries, returns and weight disputes show up here." },
  delivered: { title: "No finished parcels yet", description: "Delivered and returned parcels, and lost ones whose claim is settled, are listed here." },
};

function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="-m-2 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center" onClick={(e) => e.stopPropagation()}>
      <input type="checkbox" className="h-5 w-5 rounded border-slate-300 accent-emerald-600" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
    </label>
  );
}

function RowShell({ children, href, selected }: { children: React.ReactNode; href?: string; selected?: boolean }) {
  return (
    <li className={cn("flex items-center gap-3 px-4 py-3 sm:px-5", selected && "bg-emerald-50/50")}>
      {children}
      {href && (
        <Link href={href} className="-mr-2 flex h-11 w-9 shrink-0 items-center justify-center text-slate-400 hover:text-slate-700" aria-label="Open order">
          <ChevronRight size={18} aria-hidden />
        </Link>
      )}
    </li>
  );
}

/** "Book" button for one order: loads the booking context, then opens the sheet. */
function BookOne({ row }: { row: ToBookRowDTO }) {
  const [open, setOpen] = useState(false);
  const ctx = useOrderShipping(open ? row.orderId : "");
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)} loading={open && ctx.isLoading} disabled={!row.cheapest}>
        Book
      </Button>
      {open && ctx.data && <BookingSheet open onClose={() => setOpen(false)} orderId={row.orderId} orderNumber={row.orderNumber} context={ctx.data.booking} />}
    </>
  );
}

function ToBookRow({ row, selected, onSelect }: { row: ToBookRowDTO; selected: boolean; onSelect: (v: boolean) => void }) {
  return (
    <RowShell href={`/dashboard/orders/${row.orderId}`} selected={selected}>
      <Check checked={selected} onChange={onSelect} label={`Select ${row.orderNumber}`} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-slate-900">
          {row.orderNumber} <span className="font-medium text-slate-600">· {row.customerName}</span>
        </p>
        <p className="text-xs text-slate-500">
          {row.city} · {formatKg(row.weightGrams)} · {row.codAmount > 0 ? `COD ${formatRs(row.codAmount)}` : "Prepaid"}
        </p>
        <p className="mt-0.5 truncate text-xs">
          {row.cheapest ? (
            <span className="font-medium text-emerald-700">
              {row.cheapest.courierName} · {formatRs(row.cheapest.total)}
            </span>
          ) : (
            <span className="text-amber-700">{row.unavailableReason ?? "No courier available"}</span>
          )}
        </p>
      </div>
      <BookOne row={row} />
    </RowShell>
  );
}

function ShipmentRow({ s, tab, selected, onSelect }: { s: ShipmentDTO; tab: ShippingTab; selected?: boolean; onSelect?: (v: boolean) => void }) {
  const latest = s.events[0];
  return (
    <RowShell href={`/dashboard/orders/${s.orderId}`} selected={selected}>
      {onSelect && <Check checked={Boolean(selected)} onChange={onSelect} label={`Select ${s.orderNumber}`} />}
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="truncate text-sm font-semibold text-slate-900">
            {s.orderNumber} <span className="font-medium text-slate-600">· {s.destination.name}</span>
          </p>
          <StatusBadge status={s.status} />
          {s.testMode && <Badge tone="gray">Test</Badge>}
        </div>
        <p className="truncate text-xs text-slate-500">
          {s.courierName} · <span className="font-mono">{s.trackingNumber}</span> · {s.destination.city}
        </p>
        {tab === "booked" && (
          <p className="text-xs text-slate-500">
            {formatRs(s.shippingCharge)} · {s.codAmount > 0 ? `collect ${formatRs(s.codAmount)}` : "prepaid"}
            {s.pickup.scheduledFor ? ` · pickup ${formatDate(s.pickup.scheduledFor)}` : ""}
          </p>
        )}
        {tab === "delivered" && s.status === "lost" && s.claimStatus && (
          <p className="text-xs text-slate-500">{s.claimStatus === "reimbursed" ? "Lost — the courier paid your claim" : "Lost — the courier rejected the claim"}</p>
        )}
        {(tab === "in_transit" || tab === "delivered") && latest && s.status !== "lost" && (
          <p className="truncate text-xs text-slate-500">
            {eventLabel(latest)} · {formatDateTime(latest.at)}
            {tab === "delivered" && s.codRemittance.status === "pending" && s.codRemittance.expectedAt ? ` · cash due ${formatDate(s.codRemittance.expectedAt)}` : ""}
          </p>
        )}
        {s.problem && (tab === "problems" || tab === "in_transit") && (
          <p className="flex items-start gap-1 text-xs font-medium text-amber-800">
            <AlertTriangle size={13} className="mt-px shrink-0" aria-hidden /> {s.problem}
          </p>
        )}
        {tab === "problems" && (
          <div className="pt-1.5">
            <FailedDeliveryActions shipment={s} compact />
          </div>
        )}
      </div>
    </RowShell>
  );
}

export default function ShippingPage() {
  const toast = useToast();
  const { values, page, set } = useUrlParams(["tab", "search"] as const);
  const tab = (TABS.some((t) => t.value === values.tab) ? values.tab : "to_book") as ShippingTab;
  const query = useShippingList({ tab, search: values.search || undefined, page });
  const data = query.data;
  // Selection belongs to one tab / page / search.
  const selectionKey = `${tab}|${page}|${values.search}`;
  const [selection, setSelection] = useState<{ key: string; ids: string[] }>({ key: selectionKey, ids: [] });
  const selected = selection.key === selectionKey ? selection.ids : [];
  const setSelected = (next: string[] | ((cur: string[]) => string[])) => setSelection({ key: selectionKey, ids: typeof next === "function" ? next(selected) : next });
  const bulkBook = useBulkBook();
  const pickup = usePickup();


  const tabs: TabItem<ShippingTab>[] = TABS.map((t) => ({ value: t.value, label: t.label, count: data?.counts[t.value] }));
  const ids = tab === "to_book" ? (data?.orders ?? []).filter((o) => o.cheapest).map((o) => o.orderId) : (data?.shipments ?? []).filter((s) => s.canRequestPickup || tab === "booked").map((s) => s.id);
  const toggle = (id: string, on: boolean) => setSelected((cur) => (on ? [...new Set([...cur, id])] : cur.filter((x) => x !== id)));
  const allSelected = ids.length > 0 && ids.every((id) => selected.includes(id));
  const selectable = tab === "to_book" || tab === "booked";
  const rows = tab === "to_book" ? data?.orders : data?.shipments;

  const doBulkBook = () =>
    bulkBook.mutate(selected, {
      onSuccess: (r) => {
        setSelected([]);
        if (r.failed) toast.error(`${r.booked} booked, ${r.failed} couldn't be booked: ${r.results.find((x) => !x.ok)?.error ?? ""}`);
        else toast.success(`${r.booked} ${r.booked === 1 ? "order" : "orders"} booked with the cheapest courier`);
      },
      onError: (e) => toast.error(isApiError(e) ? e.message : "Couldn't book"),
    });
  const doPickup = () =>
    pickup.mutate(selected, {
      onSuccess: (r) => {
        setSelected([]);
        if (r.failed.length) toast.error(r.failed[0].reason);
        else toast.success(r.requested ? `Pickup requested for ${r.requested} ${r.requested === 1 ? "parcel" : "parcels"}` : "Those parcels already have a pickup");
      },
      onError: (e) => toast.error(isApiError(e) ? e.message : "Couldn't request a pickup"),
    });

  return (
    <>
      <PageHeader
        title="Shipping"
        description="Book couriers, print labels and follow every parcel. Parcel kahan hai? Check here."
        actions={
          <>
            <ButtonLink href="/dashboard/shipping/settings" variant="ghost" icon={<Settings size={16} aria-hidden />}>
              Settings
            </ButtonLink>
            <ButtonLink href="/dashboard/shipping/calculator" variant="secondary" icon={<Calculator size={16} aria-hidden />}>
              Check rates
            </ButtonLink>
          </>
        }
      />

      <Card className="overflow-hidden">
        <div className="px-4 pt-1 sm:px-5">
          <Tabs items={tabs} value={tab} onChange={(v) => set({ tab: v === "to_book" ? "" : v })} ariaLabel="Parcels" />
        </div>
        <div className="flex flex-wrap items-center gap-2 px-4 pt-4 sm:px-5">
          <SearchInput key={tab} defaultValue={values.search} onSearch={(v) => set({ search: v })} placeholder={tab === "to_book" ? "Search orders" : "Search order or tracking no."} className="min-w-0 flex-1 basis-48" />
        </div>

        {selectable && ids.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-y border-slate-100 bg-slate-50/70 px-4 py-2 sm:px-5">
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-700">
              <input type="checkbox" className="h-5 w-5 rounded border-slate-300 accent-emerald-600" checked={allSelected} onChange={(e) => setSelected(e.target.checked ? ids : [])} />
              {selected.length ? `${selected.length} selected` : "Select all"}
            </label>
            <div className="ml-auto flex flex-wrap gap-2">
              {tab === "to_book" && (
                <Button size="sm" icon={<Truck size={16} aria-hidden />} disabled={!selected.length} loading={bulkBook.isPending} onClick={doBulkBook}>
                  Book cheapest{selected.length ? ` (${selected.length})` : ""}
                </Button>
              )}
              {tab === "booked" && (
                <>
                  <a
                    href={selected.length ? `/print/labels?ids=${selected.join(",")}` : undefined}
                    target="_blank"
                    rel="noreferrer"
                    aria-disabled={!selected.length}
                    className={buttonClasses("secondary", "sm", cn(!selected.length && "pointer-events-none opacity-50"))}
                  >
                    <Printer size={16} aria-hidden /> Print labels
                  </a>
                  <Button size="sm" icon={<PackageCheck size={16} aria-hidden />} disabled={!selected.length} loading={pickup.isPending} onClick={doPickup}>
                    Request pickup{selected.length ? ` (${selected.length})` : ""}
                  </Button>
                </>
              )}
            </div>
          </div>
        )}

        <div className={cn(!(selectable && ids.length > 0) && "mt-3 border-t border-slate-100", query.isFetching && data && "opacity-70 transition-opacity")}>
          {query.isLoading && !data ? (
            <SkeletonList rows={5} />
          ) : query.isError && !data ? (
            <ErrorState onRetry={() => void query.refetch()} />
          ) : !rows?.length ? (
            <EmptyState
              icon={tab === "problems" ? PackageCheck : Truck}
              title={values.search ? "No matches" : EMPTY[tab].title}
              description={values.search ? "Try a different order number or name." : EMPTY[tab].description}
              action={tab === "to_book" && !values.search ? <ButtonLink href="/dashboard/orders?status=confirmed" variant="secondary">See confirmed orders</ButtonLink> : undefined}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {tab === "to_book"
                ? data!.orders!.map((o) => <ToBookRow key={o.orderId} row={o} selected={selected.includes(o.orderId)} onSelect={(v) => toggle(o.orderId, v)} />)
                : data!.shipments!.map((s) => <ShipmentRow key={s.id} s={s} tab={tab} selected={selected.includes(s.id)} onSelect={tab === "booked" ? (v) => toggle(s.id, v) : undefined} />)}
            </ul>
          )}
        </div>
        {data && data.totalPages > 1 && (
          <div className="border-t border-slate-100 px-4 py-3 sm:px-5">
            <Pagination page={data.page} totalPages={data.totalPages} total={data.total} limit={data.limit} onPageChange={(p) => set({ page: p })} />
          </div>
        )}
      </Card>
    </>
  );
}
