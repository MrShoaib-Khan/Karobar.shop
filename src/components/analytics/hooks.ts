"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { apiGet, withQuery } from "@/lib/fetcher";
import type { HomeDTO, HomeRange } from "@/services/analytics/home";
import type { RangeKey } from "@/services/analytics/range";
import type { ReportMap, ReportName } from "@/services/analytics/reports";

export type { HomeDTO, HomeRange, ReportMap, ReportName };

export interface RangeState {
  range: RangeKey;
  from?: string;
  to?: string;
}

export function useHome(range: HomeRange) {
  return useQuery({
    queryKey: ["analytics", "home", range],
    queryFn: () => apiGet<HomeDTO>(withQuery("/api/analytics/home", { range })),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
}

function rangeParams(r: RangeState) {
  return r.range === "custom" ? { range: r.range, from: r.from, to: r.to } : { range: r.range };
}

export function useReport<K extends ReportName>(report: K, r: RangeState) {
  return useQuery({
    queryKey: ["analytics", "report", report, r.range, r.from ?? "", r.to ?? ""],
    queryFn: () => apiGet<ReportMap[K]>(withQuery("/api/analytics/reports", { report, ...rangeParams(r) })),
    placeholderData: keepPreviousData,
  });
}

export function exportUrl(report: ReportName, r: RangeState): string {
  return withQuery("/api/analytics/export", { report, ...rangeParams(r) });
}
