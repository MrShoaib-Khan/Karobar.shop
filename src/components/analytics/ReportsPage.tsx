"use client";

import { useUrlParams } from "@/components/orders/bits";
import { PageHeader, Tabs } from "@/components/ui";
import { RANGE_KEYS, type RangeKey } from "@/services/analytics/range";
import type { ReportName } from "@/services/analytics/reports";

import type { RangeState } from "./hooks";
import { RangePicker } from "./RangePicker";
import { AgentTab, CustomersTab, MoneyTab, OrdersTab, ProductsTab, SalesTab, ShippingTab } from "./tabs";

const TABS: { value: ReportName; label: string }[] = [
  { value: "sales", label: "Sales" },
  { value: "orders", label: "Orders" },
  { value: "products", label: "Products" },
  { value: "customers", label: "Customers" },
  { value: "agent", label: "AI agent" },
  { value: "shipping", label: "Shipping & returns" },
  { value: "money", label: "Money" },
];

const isRange = (v: string): v is RangeKey => (RANGE_KEYS as readonly string[]).includes(v);

/** Reports: one tab per report, a shared date range (kept in the URL) and CSV export per report. */
export default function ReportsPage() {
  const { values, set } = useUrlParams(["tab", "range", "from", "to"] as const);
  const tab = (TABS.some((t) => t.value === values.tab) ? values.tab : "sales") as ReportName;
  const range: RangeState = isRange(values.range) ? { range: values.range, from: values.from || undefined, to: values.to || undefined } : { range: "30d" };
  const r: RangeState = range.range === "custom" && !(range.from && range.to) ? { range: "30d" } : range;

  const props = { range: r };
  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader title="Reports" description="How your business is doing — compared with the period before." />
      <div className="mb-4 space-y-3">
        <RangePicker
          key={`${r.range}|${r.from ?? ""}|${r.to ?? ""}`}
          value={r}
          onChange={(v) => set({ range: v.range === "30d" ? undefined : v.range, from: v.range === "custom" ? v.from : undefined, to: v.range === "custom" ? v.to : undefined })}
        />
        <Tabs<ReportName> items={TABS} value={tab} onChange={(v) => set({ tab: v === "sales" ? undefined : v })} ariaLabel="Reports" bleed={false} />
      </div>
      <div role="tabpanel" aria-label={TABS.find((t) => t.value === tab)?.label}>
        {tab === "sales" && <SalesTab {...props} />}
        {tab === "orders" && <OrdersTab {...props} />}
        {tab === "products" && <ProductsTab {...props} />}
        {tab === "customers" && <CustomersTab {...props} />}
        {tab === "agent" && <AgentTab {...props} />}
        {tab === "shipping" && <ShippingTab {...props} />}
        {tab === "money" && <MoneyTab {...props} />}
      </div>
    </div>
  );
}
