"use client";

import { AlertTriangle, ArrowDownLeft, Banknote, Truck } from "lucide-react";
import { useState } from "react";

import { Card, CardBody, CardHeader, ErrorState, Field, Select, Skeleton, StatCard, TextInput } from "@/components/ui";
import { cn } from "@/lib/cn";
import { pkMonthRange } from "@/services/ledger/labels";
import { formatDate, formatRs } from "@/services/orders/format";
import type { LedgerSummaryDTO } from "@/types/payments";

import { useLedgerSummary } from "./hooks";

type Preset = "this_month" | "last_month" | "last_90" | "custom";

function rangeFor(preset: Preset, custom: { from: string; to: string }): { from?: string; to?: string } {
  const now = new Date();
  if (preset === "this_month") return pkMonthRange(now);
  if (preset === "last_month") {
    const d = new Date(now);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - 1);
    return pkMonthRange(d);
  }
  if (preset === "last_90") {
    const to = pkMonthRange(now).to;
    const from = new Date(now.getTime() - 89 * 86400_000 + 5 * 3600_000).toISOString().slice(0, 10);
    return { from, to };
  }
  return { from: custom.from || undefined, to: custom.to || undefined };
}

function Line({ label, value, sign, muted }: { label: string; value: number; sign: "+" | "−"; muted?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between gap-3 py-2 text-sm", muted && value === 0 && "text-slate-400")}>
      <dt className={cn(!(muted && value === 0) && "text-slate-600")}>{label}</dt>
      <dd className={cn("font-semibold tabular-nums", value === 0 ? "text-slate-400" : sign === "+" ? "text-emerald-700" : "text-slate-900")}>
        {value === 0 ? "—" : `${sign} ${formatRs(Math.abs(value))}`}
      </dd>
    </div>
  );
}

function Breakdown({ s }: { s: LedgerSummaryDTO }) {
  const received = s.codReceived;
  const base = received + s.codOutstanding;
  const pct = base > 0 ? Math.round((received / base) * 100) : 0;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title="Cash on delivery" description="COD paid to you vs COD still with couriers." />
        <CardBody className="space-y-3">
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-slate-500">
              <span className="font-bold text-slate-900">{formatRs(received)}</span> received · {formatRs(s.codOutstanding)} to come
            </span>
            <span className="font-semibold text-slate-700">{pct}%</span>
          </div>
          <div className="flex h-2.5 overflow-hidden rounded-full bg-amber-100" aria-hidden>
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
          </div>
          <dl className="divide-y divide-slate-100">
            <div className="flex items-center justify-between gap-3 py-2 text-sm">
              <dt className="text-slate-600">COD delivered in this period</dt>
              <dd className="font-semibold tabular-nums text-slate-900">{formatRs(s.codExpected)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2 text-sm">
              <dt className="text-slate-600">Still with couriers</dt>
              <dd className="font-semibold tabular-nums text-amber-700">{s.codOutstanding > 0 ? formatRs(s.codOutstanding) : "—"}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2 text-sm">
              <dt className="text-slate-600">Late (past payout date)</dt>
              <dd className={cn("font-semibold tabular-nums", s.codOverdue > 0 ? "text-red-600" : "text-slate-400")}>{s.codOverdue > 0 ? formatRs(s.codOverdue) : "—"}</dd>
            </div>
          </dl>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Where the money went" description="Received minus charges, refunds and fees." />
        <CardBody>
          <dl className="divide-y divide-slate-100">
            <Line label="COD received" value={s.codReceived} sign="+" muted />
            <Line label="Online & bank transfers" value={s.prepaidReceived} sign="+" muted />
            {s.claims !== 0 && <Line label="Courier claims paid" value={s.claims} sign="+" />}
            {s.adjustments !== 0 && <Line label="Adjustments" value={s.adjustments} sign={s.adjustments > 0 ? "+" : "−"} />}
            <Line label="Refunds" value={s.refunds} sign="−" muted />
            <Line label="Delivery charges" value={s.shippingCharges} sign="−" muted />
            <Line label="Return charges" value={s.returnCharges} sign="−" muted />
            {s.weightAdjustments !== 0 && <Line label="Weight differences" value={s.weightAdjustments} sign={s.weightAdjustments > 0 ? "−" : "+"} />}
            <Line label="Karobar fees" value={s.platformFees} sign="−" muted />
            <div className="flex items-center justify-between gap-3 pt-3 text-base font-bold text-slate-900">
              <dt>Net payable to you</dt>
              <dd className="tabular-nums">{formatRs(s.netPayable)}</dd>
            </div>
          </dl>
        </CardBody>
      </Card>
    </div>
  );
}

export default function OverviewTab() {
  const [preset, setPreset] = useState<Preset>("this_month");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const range = rangeFor(preset, custom);
  const query = useLedgerSummary(range);
  const s = query.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field label="Period" className="sm:w-48">
          <Select
            value={preset}
            onChange={(e) => setPreset(e.target.value as Preset)}
            options={[
              { value: "this_month", label: "This month" },
              { value: "last_month", label: "Last month" },
              { value: "last_90", label: "Last 90 days" },
              { value: "custom", label: "Custom dates" },
            ]}
          />
        </Field>
        {preset === "custom" && (
          <div className="grid grid-cols-2 gap-3 sm:flex">
            <Field label="From">
              <TextInput type="date" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
            </Field>
            <Field label="To">
              <TextInput type="date" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
            </Field>
          </div>
        )}
        {s && preset !== "custom" && (
          <p className="pb-3 text-sm text-slate-500">
            {formatDate(`${s.from}T12:00:00+05:00`)} – {formatDate(`${s.to}T12:00:00+05:00`)}
          </p>
        )}
      </div>

      {query.error && !s ? (
        <Card>
          <ErrorState onRetry={() => void query.refetch()} />
        </Card>
      ) : (
        <>
          <div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-700 p-5 text-white shadow-card sm:p-6">
            <p className="text-sm font-medium text-emerald-100">Net payable to you</p>
            {s ? <p className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">{formatRs(s.netPayable)}</p> : <Skeleton className="mt-2 h-9 w-40 bg-white/20" />}
            <p className="mt-1 text-sm text-emerald-100">Money received minus delivery charges, refunds and fees.</p>
            {s && s.payouts !== 0 && (
              <p className="mt-3 text-sm text-emerald-50">
                Paid out {formatRs(s.payouts)} · Balance <span className="font-bold">{formatRs(s.balance)}</span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatCard label="COD received" value={formatRs(s?.codReceived)} icon={Truck} loading={!s} />
            <StatCard label="Online & transfers" value={formatRs(s?.prepaidReceived)} icon={ArrowDownLeft} tone="blue" loading={!s} />
            <StatCard label="With couriers" value={formatRs(s?.codOutstanding)} icon={Banknote} tone="amber" loading={!s} hint="Expected, not paid yet" />
            <StatCard label="Late COD" value={formatRs(s?.codOverdue)} icon={AlertTriangle} tone="red" loading={!s} hint={s && s.codOverdue > 0 ? "Follow up with the courier" : "Nothing late"} />
          </div>

          {s && <Breakdown s={s} />}
        </>
      )}
    </div>
  );
}
