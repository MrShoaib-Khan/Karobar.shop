"use client";

import { Check, Gift, Handshake } from "lucide-react";

import { Card, CardBody, CardHeader, Field, TextInput, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import { EXAMPLE_MONTH, estimateMonth } from "@/services/billing/estimate";

import { formatRs } from "./lib";

export interface PlanForm {
  planType: "free" | "custom";
  commissionPercent: string;
  monthlyFee: string;
  aiFeePerOrder: string;
  shippingMarkupPercent: string;
  freeOrdersPerMonth: string;
  notes: string;
  agreedAt: string;
  validUntil: string;
}

export const EMPTY_PLAN: PlanForm = {
  planType: "free",
  commissionPercent: "2",
  monthlyFee: "2000",
  aiFeePerOrder: "5",
  shippingMarkupPercent: "10",
  freeOrdersPerMonth: "50",
  notes: "",
  agreedAt: "",
  validUntil: "",
};

const num = (s: string) => {
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};

/** The plan part of an API body. */
export function planPayload(f: PlanForm) {
  return {
    planType: f.planType,
    commissionPercent: f.planType === "free" ? 0 : num(f.commissionPercent),
    monthlyFee: f.planType === "free" ? 0 : Math.round(num(f.monthlyFee)),
    aiFeePerOrder: f.planType === "free" ? 0 : Math.round(num(f.aiFeePerOrder)),
    shippingMarkupPercent: f.planType === "free" ? 0 : num(f.shippingMarkupPercent),
    freeOrdersPerMonth: f.planType === "free" ? 0 : Math.round(num(f.freeOrdersPerMonth)),
    notes: f.notes || null,
  };
}

const isoDay = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" }) : "");

export function planFormFrom(p: { planType: string; commissionPercent: number; monthlyFee: number; aiFeePerOrder: number; shippingMarkupPercent: number; freeOrdersPerMonth: number; notes?: string | null; agreedAt?: string | null; validUntil?: string | null } | null): PlanForm {
  if (!p) return EMPTY_PLAN;
  if (p.planType === "free") return { ...EMPTY_PLAN, planType: "free", notes: p.notes ?? "" };
  return {
    planType: "custom",
    commissionPercent: String(p.commissionPercent),
    monthlyFee: String(p.monthlyFee),
    aiFeePerOrder: String(p.aiFeePerOrder),
    shippingMarkupPercent: String(p.shippingMarkupPercent),
    freeOrdersPerMonth: String(p.freeOrdersPerMonth),
    notes: p.notes ?? "",
    agreedAt: isoDay(p.agreedAt),
    validUntil: isoDay(p.validUntil),
  };
}

/** Number box with a unit on the right ("%"). Props flow through Field (id, aria-*). */
function PercentInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="relative">
      <TextInput {...props} className="pr-9" />
      <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3.5 text-sm font-medium text-slate-500">%</span>
    </div>
  );
}

function TypeCard({ active, onClick, icon: Icon, title, text }: { active: boolean; onClick: () => void; icon: typeof Gift; title: string; text: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn("relative flex min-h-[84px] items-start gap-3 rounded-2xl border-2 p-3.5 text-left transition", active ? "border-emerald-500 bg-emerald-50/60" : "border-slate-200 bg-white hover:border-slate-300")}
    >
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", active ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-500")}>
        <Icon size={19} aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-bold text-slate-900">{title}</span>
        <span className="block text-xs text-slate-500">{text}</span>
      </span>
      {active && <Check size={18} className="absolute right-3 top-3 text-emerald-600" aria-hidden />}
    </button>
  );
}

/** Free / Custom choice + the custom terms. `errors(field)` maps server errors. */
export function PlanTermsFields({ value, onChange, errors, prefix = "" }: { value: PlanForm; onChange: (v: PlanForm) => void; errors: (field: string) => string | undefined; prefix?: string }) {
  const set = (patch: Partial<PlanForm>) => onChange({ ...value, ...patch });
  const decimal = (s: string) => s.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");
  const digits = (s: string) => s.replace(/\D/g, "");
  const e = (f: string) => errors(`${prefix}${f}`);
  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Plan" className="grid gap-3 sm:grid-cols-2">
        <TypeCard active={value.planType === "free"} onClick={() => set({ planType: "free" })} icon={Gift} title="Free" text="Rs 0 everything — for beta sellers" />
        <TypeCard active={value.planType === "custom"} onClick={() => set({ planType: "custom" })} icon={Handshake} title="Custom deal" text="Commission, monthly fee, AI fee…" />
      </div>
      {value.planType === "custom" && (
        <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
          <Field label="Commission" hint="of delivered sales" error={e("commissionPercent")}>
            <PercentInput inputMode="decimal" value={value.commissionPercent} onChange={(ev) => set({ commissionPercent: decimal(ev.target.value) })} />
          </Field>
          <Field label="Monthly fee" error={e("monthlyFee")}>
            <TextInput inputMode="numeric" value={value.monthlyFee} onChange={(ev) => set({ monthlyFee: digits(ev.target.value) })} prefix="Rs" />
          </Field>
          <Field label="AI fee / order" hint="orders the AI booked" error={e("aiFeePerOrder")}>
            <TextInput inputMode="numeric" value={value.aiFeePerOrder} onChange={(ev) => set({ aiFeePerOrder: digits(ev.target.value) })} prefix="Rs" />
          </Field>
          <Field label="Shipping markup" hint="hidden in parcel rates" error={e("shippingMarkupPercent")}>
            <PercentInput inputMode="decimal" value={value.shippingMarkupPercent} onChange={(ev) => set({ shippingMarkupPercent: decimal(ev.target.value) })} />
          </Field>
          <Field label="Free orders / month" hint="no commission" error={e("freeOrdersPerMonth")}>
            <TextInput inputMode="numeric" value={value.freeOrdersPerMonth} onChange={(ev) => set({ freeOrdersPerMonth: digits(ev.target.value) })} />
          </Field>
          <div className="hidden sm:block" />
          <Field label="Deal agreed on" error={errors("agreedAt")}>
            <TextInput type="date" value={value.agreedAt} onChange={(ev) => set({ agreedAt: ev.target.value })} />
          </Field>
          <Field label="Valid until" hint="optional" error={errors("validUntil")}>
            <TextInput type="date" value={value.validUntil} onChange={(ev) => set({ validUntil: ev.target.value })} />
          </Field>
        </div>
      )}
      <Field label="Deal notes" hint="Private — e.g. “2% after first 3 months”." error={e("notes")}>
        <Textarea rows={2} value={value.notes} onChange={(ev) => set({ notes: ev.target.value })} maxLength={2000} />
      </Field>
    </div>
  );
}

/** Live "what this seller would pay" for the example month. */
export function PricePreview({ value, className }: { value: PlanForm; className?: string }) {
  const p = planPayload(value);
  const e = estimateMonth(p, EXAMPLE_MONTH);
  const free = p.planType === "free";
  const rows: [string, string, number][] = [
    ["Commission", `${e.billableOrders} orders × Rs 2,500 × ${p.commissionPercent}%`, e.commission],
    ["Monthly fee", "fixed", e.monthlyFee],
    ["AI fee", `${EXAMPLE_MONTH.aiOrders} AI orders × ${formatRs(p.aiFeePerOrder)}`, e.aiFee],
  ];
  return (
    <Card className={cn("overflow-hidden", className)}>
      <CardHeader title="What they'd pay" description={`Example month: ${EXAMPLE_MONTH.orders} orders (${EXAMPLE_MONTH.aiOrders} by AI), avg Rs 2,500, ${EXAMPLE_MONTH.parcels} parcels at Rs 250`} />
      <CardBody className="space-y-3">
        {free ? (
          <p className="rounded-xl bg-emerald-50 px-3 py-3 text-sm text-emerald-900">Free plan — they pay nothing and parcels go at cost. Great for the first 10 beta sellers.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {rows.map(([k, sub, v]) => (
              <li key={k} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0">
                  <span className="text-slate-700">{k}</span>
                  <span className="block truncate text-xs text-slate-400">{sub}</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums text-slate-900">{formatRs(v)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-baseline justify-between gap-3 border-t border-slate-100 pt-3">
          <span className="text-sm font-bold text-slate-900">Invoice each month</span>
          <span className="text-2xl font-extrabold tabular-nums text-slate-900">{formatRs(e.invoiceTotal)}</span>
        </div>
        {!free && (
          <div className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
            <p>
              Plus shipping margin <strong className="text-slate-900">{formatRs(e.shippingMargin)}</strong> — they see a parcel at {formatRs(e.sellerParcelPrice)} instead of Rs 250.
            </p>
            <p className="mt-1 font-semibold text-emerald-700">Your revenue ≈ {formatRs(e.platformRevenue)} / month</p>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
