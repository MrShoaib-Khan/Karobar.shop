"use client";

import { Download, Info } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { Thumb } from "@/components/orders/bits";
import { Badge, Card, CardHeader, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { ORDER_CHANNEL_LABELS, ORDER_CHANNELS } from "@/constants/channels";
import { cn } from "@/lib/cn";
import { pctChange } from "@/services/analytics/range";
import type { Metric, RangeMeta, ReportMap, ReportName } from "@/services/analytics/reports";
import { formatRs } from "@/services/orders/format";

import { BarList, CHANNEL_COLORS, StackedBars, canCompare, SwatchLegend, TrendChart, TrendLegend } from "./charts";
import { num, pct, rsShort, type Better } from "./format";
import { exportUrl, useReport, type RangeState } from "./hooks";
import { CompactTable, type CompactColumn } from "./CompactTable";
import { ChangeBadge, MetricCard } from "./MetricCard";

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

function ExportLink({ report, range }: { report: ReportName; range: RangeState }) {
  return (
    <a
      href={exportUrl(report, range)}
      download
      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
    >
      <Download size={14} aria-hidden /> CSV
    </a>
  );
}

function Section({ title, description, action, children, className }: { title: ReactNode; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader title={title} description={description} action={action} />
      {children}
    </Card>
  );
}

function Metrics({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>;
}

function HowWeCount({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 px-1 text-xs leading-5 text-slate-500">
      <Info size={14} className="mt-0.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

function vsPrev(meta: RangeMeta | undefined, text: string) {
  return meta ? `${text} · ${meta.previousLabel.toLowerCase() === "yesterday" ? "yesterday" : meta.previousLabel}` : undefined;
}

/** Loading / error wrapper for a report tab. */
function useTab<K extends ReportName>(name: K, range: RangeState) {
  const q = useReport(name, range);
  const fallback = q.isError && !q.data ? (
    <Card>
      <ErrorState onRetry={() => void q.refetch()} />
    </Card>
  ) : !q.data ? (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-2xl" />
    </div>
  ) : null;
  return { data: q.data as ReportMap[K] | undefined, fallback, fading: q.isFetching && q.isPlaceholderData };
}

function M({ label, metric, format, better, prevText }: { label: string; metric: Metric; format: (n: number) => string; better?: Better; prevText?: string }) {
  return <MetricCard label={label} value={format(metric.value)} metric={metric} better={better} previous={prevText ?? `${format(metric.previous)} before`} />;
}

const days = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 1 })} day${n === 1 ? "" : "s"}`;

// ---------------------------------------------------------------------------
// Sales
// ---------------------------------------------------------------------------

export function SalesTab({ range }: { range: RangeState }) {
  const { data, fallback, fading } = useTab("sales", range);
  const [measure, setMeasure] = useState<"orders" | "delivered">("orders");
  if (!data) return fallback;
  const t = data.totals;
  const prev = (v: string) => vsPrev(data.range, v);
  const points = data.series.map((p) => ({ label: p.label, current: measure === "orders" ? p.ordersValue : p.deliveredSales, previous: measure === "orders" ? p.prevOrdersValue : p.prevDeliveredSales }));
  type Row = (typeof data.series)[number];
  const rows = [...data.series].filter((p) => p.orders || p.ordersValue || p.deliveredSales).reverse();
  const columns: CompactColumn<Row>[] = [
    { key: "period", header: data.range.granularity === "hour" ? "Hour" : data.range.granularity === "week" ? "Week of" : "Day", cell: (r) => r.label, mobile: "title" },
    { key: "value", header: "Orders value", cell: (r) => formatRs(r.ordersValue), align: "right", mobile: "value" },
    { key: "orders", header: "Orders", cell: (r) => num(r.orders), align: "right" },
    { key: "delivered", header: "Delivered sales", cell: (r) => formatRs(r.deliveredSales), align: "right", metaLabel: "Delivered" },
    { key: "aov", header: "Avg order", cell: (r) => (r.aov ? formatRs(r.aov) : "—"), align: "right", mobile: "hide" },
  ];
  return (
    <div className={cn("space-y-4 transition-opacity", fading && "opacity-60")}>
      <Metrics>
        <M label="Orders value" metric={t.ordersValue} format={formatRs} prevText={prev(rsShort(t.ordersValue.previous))} />
        <M label="Delivered sales" metric={t.deliveredSales} format={formatRs} prevText={prev(rsShort(t.deliveredSales.previous))} />
        <M label="Orders" metric={t.orders} format={num} prevText={prev(num(t.orders.previous))} />
        <M label="Average order" metric={t.aov} format={formatRs} prevText={prev(rsShort(t.aov.previous))} />
      </Metrics>
      <Section
        title={measure === "orders" ? "Orders value over time" : "Delivered sales over time"}
        description={`${data.range.label} vs ${data.range.previousLabel}`}
        action={
          <div role="group" aria-label="Measure" className="inline-flex rounded-lg bg-slate-100 p-0.5">
            {(["orders", "delivered"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={measure === m}
                onClick={() => setMeasure(m)}
                className={cn("h-9 rounded-md px-2.5 text-xs font-semibold", measure === m ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600")}
              >
                {m === "orders" ? "Orders value" : "Delivered"}
              </button>
            ))}
          </div>
        }
      >
        <div className="px-2 pb-3 pt-3 sm:px-4">
          <TrendChart data={points} currentLabel={data.range.label} previousLabel={data.range.previousLabel} />
          <div className="px-2 pt-2">
            <TrendLegend currentLabel={data.range.label} previousLabel={canCompare(points) ? data.range.previousLabel : undefined} />
          </div>
        </div>
      </Section>
      <Section title="By period" description={rows.length ? "Days with no orders are hidden." : undefined} action={<ExportLink report="sales" range={range} />}>
        <CompactTable columns={columns} rows={rows} getRowKey={(r) => r.key} empty={<EmptyState title="No sales in this period" description="Try a longer date range." className="py-8" />} />
      </Section>
      <HowWeCount>
        <strong>Orders value</strong> = orders placed in the period (cancelled not counted). <strong>Delivered sales</strong> = orders delivered in the period, minus refunds; parcels that came back are not counted. Cancelled: {num(t.cancelledOrders.value)} order{t.cancelledOrders.value === 1 ? "" : "s"}.
      </HowWeCount>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export function OrdersTab({ range }: { range: RangeState }) {
  const { data, fallback, fading } = useTab("orders", range);
  if (!data) return fallback;
  const t = data.totals;
  const series = ORDER_CHANNELS.map((c) => ({ key: c, label: ORDER_CHANNEL_LABELS[c], color: CHANNEL_COLORS[c] }));
  const used = series.filter((s) => data.series.some((p) => p[s.key] > 0));
  const hint = (count: number, prev: number) => <ChangeBadge metric={{ value: count, previous: prev, change: pctChange(count, prev) }} />;
  return (
    <div className={cn("space-y-4 transition-opacity", fading && "opacity-60")}>
      <Metrics>
        <M label="Orders placed" metric={t.orders} format={num} prevText={vsPrev(data.range, num(t.orders.previous))} />
        <M label="Cancelled" metric={t.cancelRate} format={pct} better="down" prevText={vsPrev(data.range, pct(t.cancelRate.previous))} />
        <M label="Booked by AI" metric={t.aiShare} format={pct} prevText={vsPrev(data.range, pct(t.aiShare.previous))} />
        <MetricCard label="Top channel" value={data.byChannel[0]?.label ?? "—"} previous={data.byChannel[0] ? `${num(data.byChannel[0].count)} orders` : "No orders yet"} />
      </Metrics>
      <Section title="Orders by channel" description={data.range.label}>
        <div className="px-2 pb-3 pt-3 sm:px-4">
          {data.series.some((p) => p.total > 0) ? (
            <>
              <StackedBars data={data.series} series={series} />
              <div className="px-2 pt-2">
                <SwatchLegend items={used} />
              </div>
            </>
          ) : (
            <EmptyState title="No orders in this period" description="Try a longer date range." className="py-8" />
          )}
        </div>
      </Section>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Section title="Status" description="Where those orders are now" action={<ExportLink report="orders" range={range} />}>
          <div className="p-4 sm:px-5">
            <BarList items={data.byStatus.map((s) => ({ key: s.key, label: s.label, value: s.count, display: num(s.count), hint: formatRs(s.value) }))} />
          </div>
        </Section>
        <Section title="Channel">
          <div className="p-4 sm:px-5">
            <BarList items={data.byChannel.map((s) => ({ key: s.key, label: s.label, value: s.count, display: num(s.count), hint: hint(s.count, s.previousCount), color: CHANNEL_COLORS[s.key] }))} />
          </div>
        </Section>
        <Section title="Payment method">
          <div className="p-4 sm:px-5">
            <BarList items={data.byPayment.map((s) => ({ key: s.key, label: s.label, value: s.count, display: num(s.count), hint: formatRs(s.value) }))} />
          </div>
        </Section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export function ProductsTab({ range }: { range: RangeState }) {
  const { data, fallback, fading } = useTab("products", range);
  const [by, setBy] = useState<"revenue" | "units">("revenue");
  if (!data) return fallback;
  const t = data.totals;
  type Row = ReportMap["products"]["topByRevenue"][number];
  type Low = ReportMap["products"]["lowStock"][number];
  const rows = by === "revenue" ? data.topByRevenue : data.topByUnits;
  const columns: CompactColumn<Row>[] = [
    {
      key: "name",
      header: "Product",
      mobile: "title",
      cell: (r) => (
        <span className="flex min-w-0 items-center gap-3">
          <Thumb src={r.imageUrl} alt="" size={36} />
          <span className="truncate font-semibold text-slate-900">{r.name}</span>
        </span>
      ),
    },
    { key: "revenue", header: "Sales", cell: (r) => formatRs(r.revenue), align: "right", mobile: "value" },
    { key: "units", header: "Sold", cell: (r) => num(r.units), align: "right" },
    { key: "orders", header: "Orders", cell: (r) => num(r.orders), align: "right", mobile: "hide" },
    { key: "change", header: "vs before", metaLabel: false, cell: (r) => <ChangeBadge metric={{ value: r.revenue, previous: r.previousRevenue, change: pctChange(r.revenue, r.previousRevenue) }} />, align: "right" },
  ];
  const lowColumns: CompactColumn<Low>[] = [
    {
      key: "name",
      header: "Product",
      mobile: "title",
      cell: (r) => (
        <Link href={`/dashboard/products?stock=${r.productId}`} className="flex min-h-11 min-w-0 items-center gap-3 hover:underline">
          <Thumb src={r.imageUrl} alt="" size={36} />
          <span className="truncate font-semibold text-slate-900">{r.name}</span>
        </Link>
      ),
    },
    { key: "stock", header: "In stock", mobile: "value", cell: (r) => <span className={cn("font-semibold", r.stockQuantity === 0 ? "text-red-600" : "text-amber-700")}>{r.stockQuantity === 0 ? "Sold out" : num(r.stockQuantity)}</span>, align: "right" },
    { key: "sold", header: "Sold (30 days)", cell: (r) => num(r.soldLast30Days), align: "right" },
    { key: "left", header: "Runs out in", cell: (r) => (r.stockQuantity === 0 ? "Now" : r.daysLeft === null ? "Not selling" : r.daysLeft < 1 ? "Today" : `~${days(r.daysLeft)}`), align: "right" },
  ];
  return (
    <div className={cn("space-y-4 transition-opacity", fading && "opacity-60")}>
      <Metrics>
        <M label="Items sold" metric={t.unitsSold} format={num} prevText={vsPrev(data.range, num(t.unitsSold.previous))} />
        <M label="Product sales" metric={t.productRevenue} format={formatRs} prevText={vsPrev(data.range, rsShort(t.productRevenue.previous))} />
        <M label="Products sold" metric={t.productsSold} format={num} prevText={vsPrev(data.range, num(t.productsSold.previous))} />
        <MetricCard label="Low on stock" value={num(data.lowStock.length)} previous={data.lowStock.length ? "Restock soon" : "All good"} />
      </Metrics>
      <Section
        title="Top products"
        description={data.range.label}
        action={
          <>
            <div role="group" aria-label="Rank by" className="inline-flex rounded-lg bg-slate-100 p-0.5">
              {(["revenue", "units"] as const).map((m) => (
                <button key={m} type="button" aria-pressed={by === m} onClick={() => setBy(m)} className={cn("h-9 rounded-md px-2.5 text-xs font-semibold", by === m ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600")}>
                  {m === "revenue" ? "By sales" : "By items"}
                </button>
              ))}
            </div>
            <ExportLink report="products" range={range} />
          </>
        }
      >
        <CompactTable columns={columns} rows={rows} getRowKey={(r) => r.productId} empty={<EmptyState title="No products sold in this period" className="py-8" />} />
      </Section>
      <Section title="Low on stock" description="At or below your alert level">
        <CompactTable columns={lowColumns} rows={data.lowStock} getRowKey={(r) => r.productId} empty={<EmptyState title="Stock looks healthy" description="No product is at its low-stock alert level." className="py-8" />} />
      </Section>
      <HowWeCount>Sales of each product = items in orders placed in the period, without cancelled or returned items. Delivery charges and discounts are not included.</HowWeCount>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------

const NEW_COLOR = "#00b894";
const RETURNING_COLOR = "#6a4ce2";

export function CustomersTab({ range }: { range: RangeState }) {
  const { data, fallback, fading } = useTab("customers", range);
  if (!data) return fallback;
  const t = data.totals;
  type Row = ReportMap["customers"]["topCustomers"][number];
  const columns: CompactColumn<Row>[] = [
    {
      key: "name",
      header: "Customer",
      mobile: "title",
      cell: (r) => (
        <Link href={`/dashboard/customers/${r.customerId}`} className="inline-flex min-h-11 items-center font-semibold text-slate-900 hover:underline">
          {r.name}
        </Link>
      ),
    },
    { key: "type", header: "Type", metaLabel: false, cell: (r) => <Badge tone={r.isNew ? "green" : "violet"}>{r.isNew ? "New" : "Returning"}</Badge> },
    { key: "orders", header: "Orders", cell: (r) => num(r.orders), align: "right" },
    { key: "value", header: "Spent", cell: (r) => formatRs(r.value), align: "right", mobile: "value" },
  ];
  return (
    <div className={cn("space-y-4 transition-opacity", fading && "opacity-60")}>
      <Metrics>
        <M label="Customers" metric={t.customers} format={num} prevText={vsPrev(data.range, num(t.customers.previous))} />
        <M label="New customers" metric={t.newCustomers} format={num} prevText={vsPrev(data.range, num(t.newCustomers.previous))} />
        <M label="Returning" metric={t.returningCustomers} format={num} prevText={vsPrev(data.range, num(t.returningCustomers.previous))} />
        <M label="Came back" metric={t.repeatRate} format={pct} prevText={vsPrev(data.range, pct(t.repeatRate.previous))} />
      </Metrics>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Section title="New and returning customers" description={data.range.label}>
          <div className="px-2 pb-3 pt-3 sm:px-4">
            {data.series.some((p) => p.newCustomers + p.returningCustomers > 0) ? (
              <>
                <StackedBars
                  data={data.series}
                  series={[
                    { key: "newCustomers", label: "New", color: NEW_COLOR },
                    { key: "returningCustomers", label: "Returning", color: RETURNING_COLOR },
                  ]}
                />
                <div className="px-2 pt-2">
                  <SwatchLegend items={[{ label: "New", color: NEW_COLOR }, { label: "Returning", color: RETURNING_COLOR }]} />
                </div>
              </>
            ) : (
              <EmptyState title="No customers in this period" className="py-8" />
            )}
          </div>
        </Section>
        <Section title="Sales by customer type">
          <div className="p-4 sm:px-5">
            <BarList
              items={[
                { key: "new", label: "New customers", value: t.newRevenue.value, display: formatRs(t.newRevenue.value), color: NEW_COLOR },
                { key: "returning", label: "Returning customers", value: t.returningRevenue.value, display: formatRs(t.returningRevenue.value), color: RETURNING_COLOR },
              ].filter((x) => x.value > 0)}
            />
          </div>
        </Section>
      </div>
      <Section title="Top customers" description={data.range.label} action={<ExportLink report="customers" range={range} />}>
        <CompactTable columns={columns} rows={data.topCustomers} getRowKey={(r) => r.customerId} empty={<EmptyState title="No customers in this period" className="py-8" />} />
      </Section>
      <HowWeCount>A customer is <strong>new</strong> when their first order ever is in this period, <strong>returning</strong> when they ordered before. Cancelled orders are not counted.</HowWeCount>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AI agent
// ---------------------------------------------------------------------------

export function AgentTab({ range }: { range: RangeState }) {
  const { data, fallback, fading } = useTab("agent", range);
  if (!data) return fallback;
  const t = data.totals;
  type Row = ReportMap["agent"]["series"][number];
  const rows = [...data.series].filter((p) => p.aiMessages || p.customerMessages || p.aiOrders).reverse();
  const columns: CompactColumn<Row>[] = [
    { key: "period", header: data.range.granularity === "hour" ? "Hour" : data.range.granularity === "week" ? "Week of" : "Day", cell: (r) => r.label, mobile: "title" },
    { key: "ai", header: "AI replies", cell: (r) => num(r.aiMessages), align: "right", mobile: "value" },
    { key: "in", header: "Customer messages", cell: (r) => num(r.customerMessages), align: "right", metaLabel: "Customer msgs" },
    { key: "orders", header: "AI orders", cell: (r) => num(r.aiOrders), align: "right" },
  ];
  return (
    <div className={cn("space-y-4 transition-opacity", fading && "opacity-60")}>
      <Metrics>
        <M label="Chats" metric={t.chats} format={num} prevText={vsPrev(data.range, num(t.chats.previous))} />
        <M label="AI replies" metric={t.aiMessages} format={num} prevText={vsPrev(data.range, num(t.aiMessages.previous))} />
        <MetricCard label="Orders by AI" value={num(t.aiOrders.value)} metric={t.aiOrders} previous={`${formatRs(t.aiOrdersValue.value)} in orders`} />
        <M label="Handed to you" metric={t.handoffRate} format={pct} better="down" prevText={`${num(t.handoffs.value)} chat${t.handoffs.value === 1 ? "" : "s"}`} />
      </Metrics>
      <Section
        title="AI replies over time"
        description={`${num(t.aiReplyShare.value)}% of replies to customers were written by the AI`}
        action={
          <Link href="/dashboard/ai-agent" className="flex min-h-9 items-center text-sm font-semibold text-emerald-700 hover:text-emerald-800">
            Agent settings
          </Link>
        }
      >
        <div className="px-2 pb-3 pt-3 sm:px-4">
          <TrendChart data={data.series.map((p) => ({ label: p.label, current: p.aiMessages }))} money={false} currentLabel="AI replies" />
        </div>
      </Section>
      <Section title="By period" action={<ExportLink report="agent" range={range} />}>
        <CompactTable columns={columns} rows={rows} getRowKey={(r) => r.key} empty={<EmptyState title="No chats in this period" description="Connect WhatsApp or Instagram so your AI agent can answer customers." className="py-8" />} />
      </Section>
      <HowWeCount>
        <strong>Chats</strong> = conversations where a customer wrote in this period ({num(t.newChats.value)} new). <strong>Handed to you</strong> = chats the AI passed to you ÷ chats. Orders by AI exclude cancelled orders.
      </HowWeCount>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shipping & returns
// ---------------------------------------------------------------------------

export function ShippingTab({ range }: { range: RangeState }) {
  const { data, fallback, fading } = useTab("shipping", range);
  if (!data) return fallback;
  const t = data.totals;
  type Row = ReportMap["shipping"]["couriers"][number];
  const columns: CompactColumn<Row>[] = [
    { key: "name", header: "Courier", cell: (r) => <span className="font-semibold text-slate-900">{r.name}</span>, mobile: "title" },
    { key: "booked", header: "Booked", cell: (r) => num(r.booked), align: "right", mobile: "value" },
    { key: "delivered", header: "Delivered", cell: (r) => num(r.delivered), align: "right" },
    { key: "returned", header: "Came back", cell: (r) => (r.returned ? `${num(r.returned)} (${pct(r.rtoRate)})` : "0"), align: "right" },
    { key: "days", header: "Avg delivery", metaLabel: "Takes", cell: (r) => (r.avgDeliveryDays === null ? "—" : days(r.avgDeliveryDays)), align: "right" },
    { key: "cost", header: "Avg cost", metaLabel: "Cost", cell: (r) => (r.booked ? formatRs(r.avgCost) : "—"), align: "right" },
  ];
  return (
    <div className={cn("space-y-4 transition-opacity", fading && "opacity-60")}>
      <Metrics>
        <M label="Parcels booked" metric={t.booked} format={num} prevText={vsPrev(data.range, num(t.booked.previous))} />
        <M label="Parcels returned" metric={t.rtoRate} format={pct} better="down" prevText={`${num(t.returned.value)} of ${num(t.delivered.value + t.returned.value)} finished`} />
        <M label="Avg delivery time" metric={t.avgDeliveryDays} format={days} better="down" prevText={vsPrev(data.range, days(t.avgDeliveryDays.previous))} />
        <M label="Avg shipping cost" metric={t.avgCost} format={formatRs} better="down" prevText={vsPrev(data.range, formatRs(t.avgCost.previous))} />
      </Metrics>
      <Section title="By courier" description={data.range.label} action={<ExportLink report="shipping" range={range} />}>
        <CompactTable columns={columns} rows={data.couriers} getRowKey={(r) => r.courier} empty={<EmptyState title="No parcels in this period" description="Book parcels from the Shipping page." className="py-8" />} />
      </Section>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Section title="Why customers return" description={`${num(t.returnRequests.value)} request${t.returnRequests.value === 1 ? "" : "s"} · ${pct(t.returnRate.value)} of delivered orders`}>
          <div className="p-4 sm:px-5">
            <BarList items={data.returnReasons.map((r) => ({ key: r.reason, label: r.label, value: r.count, display: num(r.count), hint: pct(r.share) }))} empty="No return requests in this period" />
          </div>
        </Section>
        <Card className="p-4 sm:px-5">
          <p className="text-sm font-bold text-slate-900">Return requests</p>
          <div className="mt-2 flex items-center gap-2">
            <p className="text-2xl font-extrabold tabular-nums text-slate-900">{pct(t.returnRate.value)}</p>
            <ChangeBadge metric={t.returnRate} better="down" />
          </div>
          <p className="mt-1 text-sm text-slate-500">of delivered orders had a return or exchange request ({num(t.returnRequests.value)}).</p>
          <Link href="/dashboard/returns" className="mt-3 inline-flex min-h-9 items-center text-sm font-semibold text-emerald-700 hover:text-emerald-800">
            Open returns
          </Link>
        </Card>
      </div>
      <HowWeCount>
        <strong>Parcels returned</strong> = parcels that came back ÷ parcels that finished (delivered or returned) in this period. Delivery time is from pickup to delivery.
      </HowWeCount>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

export function MoneyTab({ range }: { range: RangeState }) {
  const { data, fallback, fading } = useTab("money", range);
  if (!data) return fallback;
  const p = data.period;
  const q = data.previous;
  const m = (a: number, b: number): Metric => ({ value: a, previous: b, change: pctChange(a, b) });
  const lines: { key: string; label: string; value: number; previous: number; out?: boolean }[] = [
    { key: "cod", label: "Cash on delivery received", value: p.codReceived, previous: q.codReceived },
    { key: "prepaid", label: "Online payments received", value: p.prepaidReceived, previous: q.prepaidReceived },
    { key: "shipping", label: "Shipping charges", value: p.shippingCharges, previous: q.shippingCharges, out: true },
    { key: "returns", label: "Return charges", value: p.returnCharges, previous: q.returnCharges, out: true },
    { key: "refunds", label: "Refunds", value: p.refunds, previous: q.refunds, out: true },
    { key: "fees", label: "Karobar fees", value: p.platformFees, previous: q.platformFees, out: true },
  ];
  type Row = (typeof lines)[number];
  const columns: CompactColumn<Row>[] = [
    { key: "label", header: "Item", cell: (r) => r.label, mobile: "title" },
    { key: "value", header: data.range.label, mobile: "value", cell: (r) => <span className={cn("font-semibold tabular-nums", r.out ? "text-slate-700" : "text-emerald-700")}>{r.out && r.value ? `− ${formatRs(r.value)}` : formatRs(r.value)}</span>, align: "right" },
    { key: "previous", header: "Before", cell: (r) => formatRs(r.previous), align: "right" },
  ];
  return (
    <div className={cn("space-y-4 transition-opacity", fading && "opacity-60")}>
      <Metrics>
        <MetricCard label="COD with couriers" value={formatRs(data.codOutstanding)} previous="Not paid to you yet (all time)" />
        <MetricCard label="COD overdue" value={formatRs(data.codOverdue)} previous={data.codOverdue ? "Couriers are late" : "Nothing late"} className={data.codOverdue ? "border-red-200" : undefined} />
        <M label="Refunds" metric={m(p.refunds, q.refunds)} format={formatRs} better="down" prevText={vsPrev(data.range, rsShort(q.refunds))} />
        <M label="Net payable" metric={m(p.netPayable, q.netPayable)} format={formatRs} prevText={vsPrev(data.range, rsShort(q.netPayable))} />
      </Metrics>
      <Section
        title="Money in and out"
        description={`${data.range.label} · from your ledger`}
        action={
          <>
            <Link href="/dashboard/payments?tab=ledger" className="flex min-h-9 items-center text-sm font-semibold text-emerald-700 hover:text-emerald-800">
              Ledger
            </Link>
            <ExportLink report="money" range={range} />
          </>
        }
      >
        <CompactTable columns={columns} rows={lines} getRowKey={(r) => r.key} />
        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm sm:px-5">
          <span className="font-bold text-slate-900">Net payable</span>
          <span className="font-extrabold tabular-nums text-slate-900">{formatRs(p.netPayable)}</span>
        </div>
      </Section>
      <HowWeCount>Money in counts once it reaches you; charges and refunds count when they are due. COD with couriers covers every delivered parcel the courier hasn&apos;t paid you for yet.</HowWeCount>
    </div>
  );
}
