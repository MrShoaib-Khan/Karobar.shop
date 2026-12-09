"use client";

import { AlertCircle, Trash2 } from "lucide-react";

import { cn } from "@/lib/cn";
import { formatRs } from "@/services/orders/format";

import { QtyStepper, Thumb } from "./bits";
import type { CartLine } from "./ProductPicker";

/** Picked lines with quantity steppers, remove buttons and per-line server errors. */
export default function CartLines({
  lines,
  onQty,
  onRemove,
  errors = {},
}: {
  lines: CartLine[];
  onQty: (key: string, qty: number) => void;
  onRemove: (key: string) => void;
  /** index → message (e.g. "Only 2 left") */
  errors?: Record<number, string>;
}) {
  const perProduct = new Map<string, number>();
  for (const l of lines) perProduct.set(l.productId, (perProduct.get(l.productId) ?? 0) + l.quantity);

  return (
    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
      {lines.map((line, index) => {
        const others = (perProduct.get(line.productId) ?? 0) - line.quantity;
        const max = line.stock !== undefined ? Math.max(line.quantity, line.stock - others) : undefined;
        const error = errors[index];
        return (
          <li key={line.key} className={cn("px-3 py-3", error && "bg-red-50/60")}>
            <div className="flex items-start gap-3">
              <Thumb src={line.imageUrl} alt="" size={44} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900">{line.name}</p>
                <p className="truncate text-xs text-slate-500">
                  {line.variantSelection.map((v) => v.option).join(" · ")}
                  {line.variantSelection.length ? " · " : ""}
                  {formatRs(line.unitPrice)} each
                </p>
              </div>
              <button
                type="button"
                onClick={() => onRemove(line.key)}
                aria-label={`Remove ${line.name}`}
                className="-mr-1 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 size={18} />
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between gap-3 pl-[56px]">
              <QtyStepper value={line.quantity} onChange={(q) => onQty(line.key, q)} max={max} label={`Quantity of ${line.name}`} />
              <span className="text-sm font-bold tabular-nums text-slate-900">{formatRs(line.unitPrice * line.quantity)}</span>
            </div>
            {error && (
              <p role="alert" className="mt-2 flex items-center gap-1.5 pl-[56px] text-xs font-semibold text-red-600">
                <AlertCircle size={14} aria-hidden />
                {error}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
