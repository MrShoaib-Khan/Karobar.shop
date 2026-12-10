"use client";

import { useState, type ReactNode } from "react";

import { cn } from "@/lib/cn";

export interface CompactColumn<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: "left" | "right";
  /**
   * Phone layout: `title` (left, bold), `value` (right, bold), `meta` (second line, joined with ·)
   * or `hide`. Default `meta`.
   */
  mobile?: "title" | "value" | "meta" | "hide";
  /** Label before a meta value on phones, e.g. "Sold". Defaults to the header when it's a string. */
  metaLabel?: string | false;
}

/**
 * Report table: a real table on md+, two-line rows on phones (no tall stacked cards), with a
 * "Show all" button when there are more than `initial` rows.
 */
export function CompactTable<T>({
  columns,
  rows,
  getRowKey,
  empty,
  initial = 10,
  caption,
}: {
  columns: CompactColumn<T>[];
  rows: T[];
  getRowKey: (row: T) => string;
  empty?: ReactNode;
  initial?: number;
  caption?: string;
}) {
  const [all, setAll] = useState(false);
  if (!rows.length) return <>{empty}</>;
  const shown = all ? rows : rows.slice(0, initial);
  const title = columns.find((c) => c.mobile === "title") ?? columns[0];
  const value = columns.find((c) => c.mobile === "value");
  const meta = columns.filter((c) => c !== title && c !== value && (c.mobile ?? "meta") === "meta");

  return (
    <div>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/60">
              {columns.map((c) => (
                <th key={c.key} scope="col" className={cn("whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500 first:pl-5 last:pr-5", c.align === "right" ? "text-right" : "text-left")}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((r) => (
              <tr key={getRowKey(r)} className="hover:bg-slate-50/60">
                {columns.map((c) => (
                  <td key={c.key} className={cn("whitespace-nowrap px-4 py-2.5 text-slate-700 tabular-nums first:pl-5 last:pr-5", c.align === "right" ? "text-right" : "text-left")}>
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-slate-100 md:hidden">
        {shown.map((r) => (
          <li key={getRowKey(r)} className="px-4 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1 text-sm font-semibold text-slate-900">{title.cell(r)}</div>
              {value && <div className="shrink-0 text-sm font-bold tabular-nums text-slate-900">{value.cell(r)}</div>}
            </div>
            {meta.length > 0 && (
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                {meta.map((c, i) => {
                  const label = c.metaLabel === false ? null : (c.metaLabel ?? (typeof c.header === "string" ? c.header : null));
                  return (
                    <span key={c.key} className="inline-flex items-center gap-1">
                      {i > 0 && <span aria-hidden className="text-slate-300">·</span>}
                      {label && <span>{label}</span>}
                      <span className="font-medium text-slate-700">{c.cell(r)}</span>
                    </span>
                  );
                })}
              </div>
            )}
          </li>
        ))}
      </ul>

      {rows.length > initial && (
        <button type="button" onClick={() => setAll((v) => !v)} className="flex min-h-11 w-full items-center justify-center border-t border-slate-100 text-sm font-semibold text-emerald-700 hover:bg-emerald-50/50">
          {all ? "Show less" : `Show all ${rows.length}`}
        </button>
      )}
    </div>
  );
}
