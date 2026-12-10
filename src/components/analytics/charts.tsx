"use client";

import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";

import { cn } from "@/lib/cn";

import { num, numShort, rsShort } from "./format";

export const CHART = {
  current: "#059669",
  currentFill: "#10b981",
  previous: "#94a3b8",
  grid: "#eef2f7",
  axis: "#64748b",
} as const;

/** Fixed channel colours (validated as a set: aqua, violet, orange, blue). */
export const CHANNEL_COLORS = { whatsapp: "#00b894", instagram: "#6a4ce2", manual: "#f47230", web: "#257de0" } as const;

// ---------------------------------------------------------------------------
// Sparkline (no axes, no hover — a stat tile's trend)
// ---------------------------------------------------------------------------

export function Sparkline({ values, className, label }: { values: number[]; className?: string; label?: string }) {
  const w = 120;
  const h = 32;
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const step = w / (values.length - 1);
  const pts = values.map((v, i) => [i * step, h - 2 - (v / max) * (h - 4)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${w},${h} L0,${h} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn("h-8 w-full", className)} role="img" aria-label={label ?? "Trend"}>
      <path d={area} fill={CHART.currentFill} opacity={0.12} />
      <path d={line} fill="none" stroke={CHART.current} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Tooltip
// ---------------------------------------------------------------------------

interface TipRow {
  label: string;
  value: string;
  color: string;
  dashed?: boolean;
}

function TipBox({ title, rows }: { title: ReactNode; rows: TipRow[] }) {
  return (
    <div className="min-w-40 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-pop">
      <p className="mb-1 font-semibold text-slate-900">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center justify-between gap-4 py-0.5 text-slate-600">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3 rounded" style={{ background: r.color, ...(r.dashed ? { backgroundImage: `repeating-linear-gradient(90deg, ${r.color} 0 3px, transparent 3px 5px)`, backgroundColor: "transparent" } : {}) }} />
            {r.label}
          </span>
          <span className="font-semibold tabular-nums text-slate-900">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

const axisTick = { fontSize: 11, fill: CHART.axis };

// ---------------------------------------------------------------------------
// Trend: current period (bars) vs previous period (dashed line)
// ---------------------------------------------------------------------------

export interface TrendPoint {
  label: string;
  current: number;
  previous?: number;
}

/** The dashed previous-period line only helps when bars are wide enough to compare (≤ 24 points). */
export function canCompare(data: TrendPoint[]): boolean {
  return data.length <= 24 && data.some((d) => (d.previous ?? 0) > 0);
}

export function TrendChart({
  data,
  money = true,
  currentLabel,
  previousLabel,
  height = 240,
}: {
  data: TrendPoint[];
  money?: boolean;
  currentLabel: string;
  previousLabel?: string;
  height?: number;
}) {
  const fmt = money ? rsShort : numShort;
  const full = money ? (v: number) => `Rs ${num(v)}` : num;
  const showPrev = previousLabel !== undefined && canCompare(data);
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} tickMargin={8} />
          <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={fmt} width={money ? 62 : 34} allowDecimals={false} tickCount={4} />
          <Tooltip
            cursor={{ fill: "#f1f5f9" }}
            content={(p: TooltipContentProps<ValueType, NameType>) =>
              p.active && p.payload?.length ? (
                <TipBox
                  title={p.label}
                  rows={[
                    { label: currentLabel, value: full(Number(p.payload[0]?.payload?.current ?? 0)), color: CHART.currentFill },
                    ...(showPrev ? [{ label: previousLabel!, value: full(Number(p.payload[0]?.payload?.previous ?? 0)), color: CHART.previous, dashed: true }] : []),
                  ]}
                />
              ) : null
            }
          />
          <Bar dataKey="current" fill={CHART.currentFill} radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
          {showPrev && <Line type="linear" dataKey="previous" stroke={CHART.previous} strokeWidth={2} strokeDasharray="4 4" dot={false} activeDot={false} isAnimationActive={false} />}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TrendLegend({ currentLabel, previousLabel }: { currentLabel: string; previousLabel?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: CHART.currentFill }} />
        {currentLabel}
      </span>
      {previousLabel && (
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4" style={{ backgroundImage: `repeating-linear-gradient(90deg, ${CHART.previous} 0 3px, transparent 3px 5px)` }} />
          {previousLabel}
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Stacked bars (e.g. orders per day by channel)
// ---------------------------------------------------------------------------

export function StackedBars<K extends string>({
  data,
  series,
  height = 240,
}: {
  data: (Record<K, number> & { label: string })[];
  series: { key: K; label: string; color: string }[];
  height?: number;
}) {
  const visible = series.filter((s) => data.some((d) => d[s.key] > 0));
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} tickMargin={8} />
          <YAxis tick={axisTick} tickLine={false} axisLine={false} width={32} allowDecimals={false} tickFormatter={numShort} />
          <Tooltip
            cursor={{ fill: "#f1f5f9" }}
            content={(p: TooltipContentProps<ValueType, NameType>) =>
              p.active && p.payload?.length ? (
                <TipBox title={p.label} rows={visible.map((s) => ({ label: s.label, value: num(Number(p.payload[0]?.payload?.[s.key] ?? 0)), color: s.color }))} />
              ) : null
            }
          />
          {visible.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} stackId="a" fill={s.color} stroke="#fff" strokeWidth={1} radius={i === visible.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} maxBarSize={36} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SwatchLegend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Bar list: horizontal bars with labels (status mix, channels, reasons) — reads well on phones
// ---------------------------------------------------------------------------

export interface BarListItem {
  key: string;
  label: ReactNode;
  value: number;
  /** Text on the right; defaults to the value. */
  display?: ReactNode;
  hint?: ReactNode;
  color?: string;
}

export function BarList({ items, empty = "Nothing in this period" }: { items: BarListItem[]; empty?: ReactNode }) {
  const max = Math.max(...items.map((i) => i.value), 1);
  if (!items.length) return <p className="py-6 text-center text-sm text-slate-500">{empty}</p>;
  return (
    <ul className="space-y-3">
      {items.map((i) => (
        <li key={i.key}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-medium text-slate-700">{i.label}</span>
            <span className="shrink-0 font-semibold tabular-nums text-slate-900">
              {i.display ?? num(i.value)}
              {i.hint && <span className="ml-1.5 text-xs font-normal text-slate-500">{i.hint}</span>}
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-100">
            <div className="h-2 rounded-full" style={{ width: `${Math.max(2, (i.value / max) * 100)}%`, background: i.color ?? CHART.currentFill }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
