"use client";

import { CalendarRange } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { RANGE_KEYS, type RangeKey } from "@/services/analytics/range";
import { pkToday } from "@/services/orders/format";

import type { RangeState } from "./hooks";

const SHORT: Record<RangeKey, string> = { today: "Today", "7d": "7 days", "30d": "30 days", "90d": "90 days", month: "This month", custom: "Custom" };

/** Segmented range choice (scrolls sideways on small phones) + a custom from/to row. */
export function RangePicker({ value, onChange, options = RANGE_KEYS }: { value: RangeState; onChange: (v: RangeState) => void; options?: readonly RangeKey[] }) {
  const today = pkToday();
  const [from, setFrom] = useState(value.from ?? "");
  const [to, setTo] = useState(value.to ?? today);
  const [open, setOpen] = useState(value.range === "custom");

  const pick = (key: RangeKey) => {
    if (key === "custom") {
      setOpen(true);
      return;
    }
    setOpen(false);
    onChange({ range: key });
  };

  return (
    <div className="min-w-0">
      <div>
        <div role="group" aria-label="Date range" className={cn("gap-1 rounded-xl bg-slate-100 p-1", options.length > 4 ? "grid grid-cols-3 sm:inline-flex" : "inline-flex")}>
          {options.map((key) => {
            const active = key === "custom" ? open || value.range === "custom" : !open && value.range === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => pick(key)}
                className={cn(
                  "flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition",
                  active ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
                )}
              >
                {key === "custom" && <CalendarRange size={14} aria-hidden />}
                {SHORT[key]}
              </button>
            );
          })}
        </div>
      </div>
      {open && (
        <form
          className="mt-2 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (from && to) onChange({ range: "custom", from, to });
          }}
        >
          <label className="flex min-w-0 flex-1 basis-32 flex-col text-xs font-semibold text-slate-500">
            From
            <input type="date" value={from} max={to || today} onChange={(e) => setFrom(e.target.value)} required className="mt-1 h-11 rounded-xl border border-slate-200 bg-white px-3 text-[15px] text-slate-900 sm:text-sm" />
          </label>
          <label className="flex min-w-0 flex-1 basis-32 flex-col text-xs font-semibold text-slate-500">
            To
            <input type="date" value={to} min={from || undefined} max={today} onChange={(e) => setTo(e.target.value)} required className="mt-1 h-11 rounded-xl border border-slate-200 bg-white px-3 text-[15px] text-slate-900 sm:text-sm" />
          </label>
          <Button type="submit" variant="secondary" disabled={!from || !to}>
            Apply
          </Button>
        </form>
      )}
    </div>
  );
}
