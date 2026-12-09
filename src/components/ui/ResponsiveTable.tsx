"use client";

import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

import { EmptyState, ErrorState } from "./EmptyState";
import { SkeletonList } from "./Skeleton";

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Card layout: the row's title (first primary column) / subtitle (second). */
  primary?: boolean;
  /** Hide this column in the phone card layout. */
  hideOnMobile?: boolean;
  align?: "left" | "right" | "center";
  className?: string;
  headerClassName?: string;
}

export interface ResponsiveTableProps<T> {
  columns: Column<T>[];
  rows: T[] | undefined;
  getRowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  /** Rendered when rows is empty (use <EmptyState/>). */
  empty?: ReactNode;
  /** Element rendered at the right of each phone card (e.g. a StatusBadge). */
  mobileAside?: (row: T) => ReactNode;
  caption?: string;
  className?: string;
}

const alignClass = { left: "text-left", right: "text-right", center: "text-center" };

/** A table on md+ screens and stacked cards on phones, from one column definition. */
export function ResponsiveTable<T>({
  columns,
  rows,
  getRowKey,
  onRowClick,
  loading,
  error,
  onRetry,
  empty,
  mobileAside,
  caption,
  className,
}: ResponsiveTableProps<T>) {
  if (loading && !rows) return <SkeletonList rows={6} />;
  if (error && !rows) return <ErrorState onRetry={onRetry} />;
  if (!rows || rows.length === 0) return <>{empty ?? <EmptyState title="Nothing here yet" />}</>;

  const primary = columns.filter((c) => c.primary);
  const rest = columns.filter((c) => !c.primary && !c.hideOnMobile);

  return (
    <div className={cn(loading && "opacity-60 transition-opacity", className)}>
      {/* md+ : table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/60">
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={cn("whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500", alignClass[c.align ?? "left"], c.headerClassName)}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => (
              <tr
                key={getRowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn("transition", onRowClick && "cursor-pointer hover:bg-emerald-50/40")}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cn("px-4 py-3.5 text-slate-700", alignClass[c.align ?? "left"], c.className)}>
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* phones: cards */}
      <ul className="divide-y divide-slate-100 md:hidden">
        {rows.map((row) => {
          const content = (
            <>
              <div className="min-w-0 flex-1">
                {primary[0] && <div className="truncate text-[15px] font-semibold text-slate-900">{primary[0].cell(row)}</div>}
                {primary[1] && <div className="truncate text-sm text-slate-500">{primary[1].cell(row)}</div>}
                {rest.length > 0 && (
                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5">
                    {rest.map((c) => (
                      <div key={c.key} className="min-w-0">
                        <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{c.header}</dt>
                        <dd className="truncate text-sm text-slate-700">{c.cell(row)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
              {mobileAside && <div className="shrink-0">{mobileAside(row)}</div>}
              {onRowClick && <ChevronRight size={18} className="mt-1 shrink-0 text-slate-300" aria-hidden />}
            </>
          );
          return (
            <li key={getRowKey(row)}>
              {onRowClick ? (
                <button type="button" onClick={() => onRowClick(row)} className="flex w-full items-start gap-3 px-4 py-4 text-left active:bg-slate-50">
                  {content}
                </button>
              ) : (
                <div className="flex items-start gap-3 px-4 py-4">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
