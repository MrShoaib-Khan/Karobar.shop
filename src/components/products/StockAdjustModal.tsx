"use client";

import { useMutation } from "@tanstack/react-query";
import { Minus, Plus, Equal } from "lucide-react";
import { useState } from "react";

import { Button, Field, Modal, TextInput, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { apiPost, isApiError } from "@/lib/fetcher";
import type { Product } from "@/types/product";
import type { StockMode } from "@/validators/products";

import { errorMessage, useRefreshCatalog } from "./hooks";

const MODES: { value: StockMode; label: string; icon: typeof Plus }[] = [
  { value: "add", label: "Add", icon: Plus },
  { value: "remove", label: "Remove", icon: Minus },
  { value: "set", label: "Set to", icon: Equal },
];

const REASONS: Record<StockMode, string[]> = {
  add: ["New stock arrived", "Customer return", "Found in count"],
  remove: ["Damaged", "Sold offline", "Lost", "Gift / sample"],
  set: ["Stock count", "Correction"],
};

/** Quick stock change with a reason (saved in the product's history). */
export default function StockAdjustModal({
  product,
  onClose,
  onSaved,
}: {
  product: Product | null;
  onClose: () => void;
  onSaved?: (p: Product) => void;
}) {
  const toast = useToast();
  const refresh = useRefreshCatalog();
  const [mode, setMode] = useState<StockMode>("add");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();

  // Reset when a different product opens (state adjusted during render).
  const [forId, setForId] = useState<string | null>(null);
  if ((product?.id ?? null) !== forId) {
    setForId(product?.id ?? null);
    setMode("add");
    setQty("");
    setReason("");
    setError(undefined);
  }

  const mutation = useMutation({
    mutationFn: (body: { mode: StockMode; quantity: number; reason: string }) =>
      apiPost<{ product: Product }>(`/api/products/${product!.id}/stock`, body),
    onSuccess: ({ product: updated }) => {
      toast.success("Stock updated", `${updated.name}: ${updated.stockQuantity.toLocaleString("en-US")} in stock`);
      refresh();
      onSaved?.(updated);
      onClose();
    },
    onError: (err) => setError(isApiError(err) ? (err.fieldError("quantity") ?? err.message) : errorMessage(err)),
  });

  const current = product?.stockQuantity ?? 0;
  const n = qty === "" ? NaN : Number(qty);
  const valid = Number.isInteger(n) && n >= (mode === "set" ? 0 : 1) && (mode !== "remove" || n <= current);
  const next = !Number.isInteger(n) ? null : mode === "set" ? n : mode === "add" ? current + n : current - n;

  const submit = () => {
    if (!Number.isInteger(n) || n < (mode === "set" ? 0 : 1)) return setError(mode === "set" ? "Enter 0 or more" : "Enter at least 1");
    if (mode === "remove" && n > current) return setError(`Only ${current} in stock`);
    mutation.mutate({ mode, quantity: n, reason: reason.trim() });
  };

  return (
    <Modal
      open={Boolean(product)}
      onClose={onClose}
      dismissible={!mutation.isPending}
      title="Update stock"
      description={product ? `${product.name} · ${current.toLocaleString("en-US")} in stock now` : undefined}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button onClick={submit} loading={mutation.isPending} disabled={!valid}>
            Save stock
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div role="radiogroup" aria-label="Change type" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={mode === m.value}
              onClick={() => {
                setMode(m.value);
                setReason("");
                setError(undefined);
              }}
              className={cn(
                "flex h-10 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition",
                mode === m.value ? "bg-white text-emerald-700 shadow-sm" : "text-slate-500 hover:text-slate-800"
              )}
            >
              <m.icon size={15} aria-hidden />
              {m.label}
            </button>
          ))}
        </div>

        <Field label={mode === "set" ? "New stock count" : mode === "add" ? "How many to add?" : "How many to remove?"} error={error}>
          <TextInput
            inputMode="numeric"
            pattern="[0-9]*"
            data-autofocus
            value={qty}
            onChange={(e) => {
              setQty(e.target.value.replace(/[^\d]/g, ""));
              setError(undefined);
            }}
            placeholder="0"
          />
        </Field>

        <div>
          <p className="mb-2 text-sm font-semibold text-slate-800">Reason (optional)</p>
          <div className="flex flex-wrap gap-2">
            {REASONS[mode].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setReason(reason === r ? "" : r)}
                aria-pressed={reason === r}
                className={cn(
                  "h-9 rounded-full border px-3 text-sm font-medium transition",
                  reason === r ? "border-emerald-500 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                )}
              >
                {r}
              </button>
            ))}
          </div>
          <TextInput className="mt-2" aria-label="Other reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Or write a note" maxLength={200} />
        </div>

        {next !== null && qty !== "" && (
          <div className={cn("flex items-center justify-between rounded-xl px-4 py-3 text-sm", next < 0 ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800")}>
            <span>New stock</span>
            <span className="text-base font-bold">
              {current.toLocaleString("en-US")} → {Math.max(next, 0).toLocaleString("en-US")}
            </span>
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
