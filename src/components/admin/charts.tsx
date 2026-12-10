"use client";

import { useState } from "react";

import { cn } from "@/lib/cn";
import { REVENUE_STREAM_LABELS, REVENUE_STREAMS } from "@/services/billing/labels";

import { compactRs, formatRs } from "./lib";

export interface TrendPoint {
  periodKey: string;
  label: string;
  commission: number;
  monthlyFee: number;
  aiFee: number;
  shippingMargin: number;
  charges: number;
  total: number;
  collected: number;
}

function niceMax(n: number): number {
  if (n <= 0) return 1000;
  const p = 10 ** Math.floor(Math.log10(n));
  const steps = [1, 2, 2.5, 5, 10];
  return steps.map((s) => s * p).find((v) => v >= n) ?? 10 * p;
}

/** Platform revenue per month: one series, columns with a hover/tap tooltip and a table for screen readers. */
export function RevenueColumns({ points, height = 168, highlight }: { points: TrendPoint[]; height?: number; highlight?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...points.map((p) => p.total), 0));
  const ticks = [0, max / 2, max];
  const shown = hover ?? points.findIndex((p) => p.periodKey === highlight);
  const tip = shown >= 0 ? points[shown] : null;

  return (
    <figure className="relative">
      <div className="flex gap-2">
        {/* y-axis */}
        <div className="relative w-12 shrink-0 text-right text-[11px] text-slate-400" style={{ height }} aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - (t / max) * 100}%` }}>
              {t === 0 ? "0" : compactRs(t).replace("Rs ", "")}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <div className="relative" style={{ height }}>
            {ticks.map((t) => (
              <div key={t} className="absolute inset-x-0 border-t border-slate-100" style={{ top: `${100 - (t / max) * 100}%` }} aria-hidden />
            ))}
            <div className="absolute inset-0 flex items-end" aria-hidden>
              {points.map((p, i) => {
                const h = Math.max(p.total > 0 ? 2 : 0, (p.total / max) * 100);
                const current = p.periodKey === highlight;
                return (
                  <button
                    key={p.periodKey}
                    type="button"
                    tabIndex={-1}
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover(null)}
                    onClick={() => setHover(hover === i ? null : i)}
                    className="group flex h-full flex-1 items-end justify-center"
                  >
                    <span
                      className={cn("w-full max-w-6 rounded-t-[4px] transition-colors", current ? "bg-emerald-600" : "bg-emerald-300 group-hover:bg-emerald-400", shown === i && !current && "bg-emerald-400")}
                      style={{ height: `${h}%` }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
          <div className="mt-1.5 flex text-center text-[11px] font-medium text-slate-500" aria-hidden>
            {points.map((p) => (
              <span key={p.periodKey} className={cn("flex-1 truncate", p.periodKey === highlight && "font-bold text-slate-800")}>
                {p.label.split(" ")[0]}
              </span>
            ))}
          </div>
        </div>
      </div>
      {tip && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs" aria-live="polite">
          <p className="flex items-baseline justify-between gap-2">
            <span className="font-bold text-slate-800">{tip.label}</span>
            <span className="text-sm font-extrabold text-slate-900">{formatRs(tip.total)}</span>
          </p>
          <p className="mt-1 text-slate-500">
            {REVENUE_STREAMS.filter((s) => tip[s] > 0)
              .map((s) => `${REVENUE_STREAM_LABELS[s]} ${formatRs(tip[s])}`)
              .join(" · ") || "No revenue"}
          </p>
        </div>
      )}
      <table className="sr-only">
        <caption>Platform revenue by month</caption>
        <thead>
          <tr>
            <th>Month</th>
            <th>Revenue</th>
            <th>Collected</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.periodKey}>
              <td>{p.label}</td>
              <td>{formatRs(p.total)}</td>
              <td>{formatRs(p.collected)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** Revenue by stream for one month: labelled horizontal bars in one hue (magnitude), value at the tip. */
export function StreamBars({ totals }: { totals: Record<(typeof REVENUE_STREAMS)[number], number> }) {
  const max = Math.max(...REVENUE_STREAMS.map((s) => totals[s]), 1);
  return (
    <ul className="space-y-3">
      {REVENUE_STREAMS.map((s) => (
        <li key={s}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="text-slate-600">
              {REVENUE_STREAM_LABELS[s]}
              {s === "shippingMargin" && <span className="ml-1 text-xs text-slate-400">(hidden in rates)</span>}
            </span>
            <span className="font-semibold tabular-nums text-slate-900">{formatRs(totals[s])}</span>
          </div>
          <div className="h-2 rounded-full bg-slate-100" aria-hidden>
            <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${(totals[s] / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
