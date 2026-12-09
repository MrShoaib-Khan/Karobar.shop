"use client";

import { AlertTriangle, CheckCircle2, Package, XCircle } from "lucide-react";

import { StatCard } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ProductStats as Stats } from "@/types/product";

export type StatFilter = "all" | "active" | "low" | "out";

/** Four numbers; tapping one filters the list. */
export default function ProductStats({
  stats,
  loading,
  selected,
  onSelect,
}: {
  stats: Stats | undefined;
  loading: boolean;
  selected: StatFilter | null;
  onSelect: (filter: StatFilter) => void;
}) {
  const cards = [
    { key: "all" as const, label: "All", value: stats?.total, icon: Package, tone: "blue" as const, hint: stats?.draft ? `${stats.draft} draft` : undefined },
    { key: "active" as const, label: "Active", value: stats?.active, icon: CheckCircle2, tone: "green" as const, hint: "Customers can order" },
    { key: "low" as const, label: "Low stock", value: stats?.lowStock, icon: AlertTriangle, tone: "amber" as const, hint: "Restock soon" },
    { key: "out" as const, label: "Out of stock", value: stats?.outOfStock, icon: XCircle, tone: "red" as const, hint: "Can't be ordered" },
  ];

  const tones = { blue: "text-blue-700", green: "text-emerald-700", amber: "text-amber-700", red: "text-red-700" };

  return (
    <>
      {/* phones: one compact row */}
      <div className="mb-4 grid grid-cols-4 gap-2 sm:hidden">
        {cards.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => onSelect(c.key)}
            aria-pressed={selected === c.key}
            className={cn(
              "flex min-h-[68px] flex-col justify-between rounded-2xl border bg-white px-2.5 py-2 text-left shadow-card transition",
              selected === c.key ? "border-emerald-500 ring-1 ring-emerald-500" : "border-slate-200/70"
            )}
          >
            {loading ? (
              <span className="block h-6 w-8 animate-pulse rounded bg-slate-200/70" aria-hidden />
            ) : (
              <span className={cn("text-xl font-extrabold leading-tight", tones[c.tone])}>{(c.value ?? 0).toLocaleString("en-US")}</span>
            )}
            <span className="text-[11px] font-semibold leading-tight text-slate-500">{c.label}</span>
          </button>
        ))}
      </div>
      <div className="mb-4 hidden grid-cols-2 gap-4 sm:grid lg:grid-cols-4">
        {cards.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => onSelect(c.key)}
            aria-pressed={selected === c.key}
            className={cn(
              "rounded-2xl text-left transition focus-visible:outline-2 focus-visible:outline-offset-2",
              selected === c.key ? "ring-2 ring-emerald-500/70" : "hover:-translate-y-0.5"
            )}
          >
            <StatCard
              label={c.key === "all" ? "All products" : c.label}
              value={(c.value ?? 0).toLocaleString("en-US")}
              icon={c.icon}
              tone={c.tone}
              hint={c.hint}
              loading={loading}
              className="h-full"
            />
          </button>
        ))}
      </div>
    </>
  );
}
