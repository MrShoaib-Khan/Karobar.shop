import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { ReactNode } from "react";

import { Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Metric } from "@/services/analytics/reports";

import { Sparkline } from "./charts";
import { changeInfo, type Better } from "./format";

const TONE = { good: "bg-emerald-50 text-emerald-700", bad: "bg-red-50 text-red-700", flat: "bg-slate-100 text-slate-600" } as const;

export function ChangeBadge({ metric, better = "up" }: { metric: Pick<Metric, "change" | "previous" | "value">; better?: Better }) {
  const c = changeInfo(metric, better);
  const Icon = c.direction === "up" ? ArrowUpRight : c.direction === "down" ? ArrowDownRight : Minus;
  return (
    <span className={cn("inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums", TONE[c.tone])}>
      <Icon size={12} aria-hidden />
      <span className="sr-only">{c.direction === "up" ? "Up" : c.direction === "down" ? "Down" : "No change"}</span>
      {c.text}
    </span>
  );
}

/** One number with its change vs the previous period and an optional sparkline. */
export function MetricCard({
  label,
  value,
  metric,
  better = "up",
  previous,
  spark,
  loading,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  metric?: Metric;
  better?: Better;
  /** e.g. "Rs 9,800 last week" */
  previous?: ReactNode;
  spark?: number[];
  loading?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col rounded-2xl border border-slate-200/70 bg-white p-3.5 shadow-card sm:p-4", className)}>
      <p className="truncate text-xs font-semibold text-slate-500 sm:text-sm">{label}</p>
      {loading ? (
        <Skeleton className="mt-2 h-7 w-24" />
      ) : (
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="truncate text-xl font-extrabold tracking-tight text-slate-900 tabular-nums sm:text-2xl">{value}</p>
          {metric && <ChangeBadge metric={metric} better={better} />}
        </div>
      )}
      {previous && !loading && <p className="mt-0.5 truncate text-[11px] text-slate-500 sm:text-xs">{previous}</p>}
      {spark && spark.length > 1 && !loading && <Sparkline values={spark} className="mt-auto pt-2" label={`${typeof label === "string" ? label : "Value"} trend`} />}
    </div>
  );
}
