"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/lib/cn";

function pageList(page: number, totalPages: number): (number | "…")[] {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const pages = new Set([1, totalPages, page - 1, page, page + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push("…");
    out.push(p);
  });
  return out;
}

/** Prev/next (+ page numbers on desktop). Works with `paginated()` API responses. */
export function Pagination({
  page,
  totalPages,
  total,
  limit,
  onPageChange,
  className,
}: {
  page: number;
  totalPages: number;
  total?: number;
  limit?: number;
  onPageChange: (page: number) => void;
  className?: string;
}) {
  if (totalPages <= 1 && !total) return null;
  const from = total && limit ? Math.min(total, (page - 1) * limit + 1) : null;
  const to = total && limit ? Math.min(total, page * limit) : null;
  const btn = "flex h-11 min-w-11 items-center justify-center rounded-xl border text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <nav aria-label="Pagination" className={cn("flex items-center justify-between gap-3 px-4 py-3", className)}>
      <p className="text-sm text-slate-500">
        {from && to && total ? (
          <>
            <span className="font-semibold text-slate-700">{from}–{to}</span> of {total}
          </>
        ) : (
          <>
            Page {page} of {totalPages}
          </>
        )}
      </p>
      <div className="flex items-center gap-1.5">
        <button type="button" className={cn(btn, "border-slate-200 bg-white px-3 text-slate-700 hover:bg-slate-50")} onClick={() => onPageChange(page - 1)} disabled={page <= 1} aria-label="Previous page">
          <ChevronLeft size={18} />
        </button>
        <div className="hidden items-center gap-1.5 sm:flex">
          {pageList(page, totalPages).map((p, i) =>
            p === "…" ? (
              <span key={`gap-${i}`} className="px-1 text-slate-400">…</span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                aria-current={p === page ? "page" : undefined}
                className={cn(btn, "px-3", p === page ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50")}
              >
                {p}
              </button>
            )
          )}
        </div>
        <button type="button" className={cn(btn, "border-slate-200 bg-white px-3 text-slate-700 hover:bg-slate-50")} onClick={() => onPageChange(page + 1)} disabled={page >= totalPages} aria-label="Next page">
          <ChevronRight size={18} />
        </button>
      </div>
    </nav>
  );
}
