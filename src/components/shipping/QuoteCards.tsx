"use client";

import { Check, Clock, Info, Truck } from "lucide-react";

import { Badge, SkeletonList } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatRs } from "@/services/orders/format";

import { formatDays } from "./format";
import type { SellerQuoteDTO } from "./types";

/**
 * Courier comparison: one card per courier, cheapest highlighted. With `onSelect` the cards are
 * radio buttons (booking sheet); without, read-only (rate calculator).
 */
export function QuoteCards({
  quotes,
  loading,
  selected,
  onSelect,
  cod,
}: {
  quotes: SellerQuoteDTO[] | undefined;
  loading?: boolean;
  selected?: string | null;
  onSelect?: (courier: string) => void;
  /** COD parcel: highlight the cheapest COD courier. */
  cod?: boolean;
}) {
  if (loading && !quotes) return <SkeletonList rows={3} />;
  if (!quotes?.length) return null;
  const available = quotes.filter((q) => q.available);
  const unavailable = quotes.filter((q) => !q.available && !q.comingSoon);
  const comingSoon = quotes.filter((q) => q.comingSoon);

  return (
    <div className="space-y-2" role={onSelect ? "radiogroup" : undefined} aria-label={onSelect ? "Choose a courier" : undefined}>
      {available.length === 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">{comingSoon.length === quotes.length ? "No courier is connected yet" : "No courier available for this city"}</p>
          <p className="mt-0.5">You can deliver it yourself and update the order status by hand.</p>
        </div>
      )}
      {available.map((q) => {
        const best = cod ? q.isCheapestCod : q.isCheapest;
        const isSelected = selected === q.courier;
        const Tag = onSelect ? "button" : "div";
        return (
          <Tag
            key={q.courier}
            {...(onSelect ? { type: "button" as const, role: "radio", "aria-checked": isSelected, onClick: () => onSelect(q.courier) } : {})}
            className={cn(
              "flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left transition",
              best ? "border-emerald-300 bg-emerald-50/60" : "border-slate-200 bg-white",
              onSelect && "min-h-16 hover:border-emerald-400",
              isSelected && "ring-2 ring-emerald-500 ring-offset-1"
            )}
          >
            <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", best ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-500")}>
              {isSelected ? <Check size={18} aria-hidden /> : <Truck size={18} aria-hidden />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-slate-900">{q.courierName}</span>
                {best && <Badge tone="green">Cheapest</Badge>}
                {q.isEstimated && <Badge tone="gray">Estimate</Badge>}
              </span>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Clock size={12} aria-hidden /> {formatDays(q.estimatedDays)}
                </span>
                {cod && <span>Cash paid out in {q.payoutDays} days</span>}
              </span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block text-base font-extrabold text-slate-900">{formatRs(q.total)}</span>
              <span className="block text-[11px] text-slate-500">all included</span>
            </span>
          </Tag>
        );
      })}
      {comingSoon.length > 0 && (
        <p className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-slate-500">
          <Badge tone="gray">Coming soon</Badge>
          {comingSoon.map((q) => q.courierName).join(", ")}
        </p>
      )}
      {unavailable.length > 0 && (
        <ul className="space-y-1 pt-1 text-xs text-slate-500">
          {unavailable.map((q) => (
            <li key={q.courier} className="flex items-start gap-1.5">
              <Info size={12} className="mt-0.5 shrink-0" aria-hidden />
              <span>{q.reason ?? `${q.courierName} isn't available`}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
