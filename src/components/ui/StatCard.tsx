import { TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

import { Skeleton } from "./Skeleton";

const iconTones = {
  green: "bg-emerald-50 text-emerald-600",
  blue: "bg-blue-50 text-blue-600",
  amber: "bg-amber-50 text-amber-600",
  violet: "bg-violet-50 text-violet-600",
  red: "bg-red-50 text-red-600",
};

/** One number with a label, e.g. "Today's sales — Rs 12,400". */
export function StatCard({
  label,
  value,
  icon: Icon,
  tone = "green",
  trend,
  hint,
  loading,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  icon?: LucideIcon;
  tone?: keyof typeof iconTones;
  /** e.g. { value: "12%", direction: "up" } */
  trend?: { value: string; direction: "up" | "down" };
  hint?: ReactNode;
  loading?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("rounded-2xl border border-slate-200/70 bg-white p-4 shadow-card sm:p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        {Icon && (
          <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", iconTones[tone])}>
            <Icon size={20} aria-hidden />
          </span>
        )}
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-7 w-28" />
      ) : (
        <p className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">{value}</p>
      )}
      {(trend || hint) && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          {trend && (
            <span className={cn("inline-flex items-center gap-1 font-semibold", trend.direction === "up" ? "text-emerald-600" : "text-red-600")}>
              {trend.direction === "up" ? <TrendingUp size={14} aria-hidden /> : <TrendingDown size={14} aria-hidden />}
              {trend.value}
            </span>
          )}
          {hint && <span className="text-slate-500">{hint}</span>}
        </div>
      )}
    </div>
  );
}
