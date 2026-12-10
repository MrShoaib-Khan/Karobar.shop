"use client";

import { Printer } from "lucide-react";
import Link from "next/link";

import { Button, buttonClasses } from "@/components/ui";
import { cn } from "@/lib/cn";

/** Screen-only bar above the labels: print + A6 / A4 switch. */
export function PrintToolbar({ count, size, hrefFor }: { count: number; size: "a6" | "a4"; hrefFor: Record<"a6" | "a4", string> }) {
  return (
    <div className="print:hidden sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
      <p className="mr-auto text-sm font-semibold text-slate-800">
        {count} {count === 1 ? "label" : "labels"}
      </p>
      <div className="flex rounded-xl border border-slate-200 p-0.5" role="group" aria-label="Paper size">
        {(["a6", "a4"] as const).map((s) => (
          <Link key={s} href={hrefFor[s]} replace className={cn("flex h-10 items-center rounded-lg px-3 text-sm font-semibold", s === size ? "bg-emerald-600 text-white" : "text-slate-600 hover:bg-slate-50")}>
            {s === "a6" ? "Label printer (A6)" : "A4 sheet (4 per page)"}
          </Link>
        ))}
      </div>
      <Button icon={<Printer size={16} aria-hidden />} onClick={() => window.print()}>
        Print
      </Button>
      <Link href="/dashboard/shipping?tab=booked" className={buttonClasses("ghost", "md")}>
        Done
      </Link>
    </div>
  );
}
