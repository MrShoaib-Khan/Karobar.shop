"use client";

import { MapPin } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { Button, Checkbox, Field, Modal, TextInput, useToast } from "@/components/ui";
import { isApiError } from "@/lib/fetcher";
import { formatRs } from "@/services/orders/format";

import { useBook, useQuote } from "./hooks";
import { QuoteCards } from "./QuoteCards";
import type { BookingContextDTO, ShipmentDTO } from "./types";

function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Book a courier for one order: parcel details, courier comparison (cheapest preselected), Book. */
export function BookingSheet({
  open,
  onClose,
  orderId,
  orderNumber,
  context,
  onBooked,
}: {
  open: boolean;
  onClose: () => void;
  orderId: string;
  orderNumber: string;
  context: BookingContextDTO;
  onBooked?: (s: ShipmentDTO) => void;
}) {
  const toast = useToast();
  const book = useBook();
  const d = context.defaults;
  const [kg, setKg] = useState(String(d.weightGrams / 1000));
  const [pieces, setPieces] = useState(String(d.pieces));
  const [cod, setCod] = useState(String(d.codAmount));
  const [fragile, setFragile] = useState(d.fragile);
  const [courier, setCourier] = useState<string | null>(context.recommended);

  const weightGrams = Math.round(Number(kg) * 1000);
  const codAmount = Math.max(0, Math.round(Number(cod) || 0));
  const weightError = !(weightGrams > 0) ? "Enter the parcel weight" : weightGrams > 100_000 ? "Too heavy" : undefined;
  const params = useDebounced(useMemo(() => ({ destinationCity: d.destinationCity, weightGrams: weightGrams > 0 ? weightGrams : d.weightGrams, codAmount, fragile }), [d.destinationCity, weightGrams, d.weightGrams, codAmount, fragile]));
  const quote = useQuote(open ? params : null);
  const quotes = quote.data?.quotes ?? context.quotes.quotes;

  // Keep a valid choice: the cheapest (COD) courier when the chosen one stops being available.
  const chosen = quotes.find((q) => q.courier === courier && q.available && (codAmount === 0 || q.supportsCod));
  const selected = chosen ?? quotes.find((q) => q.available && (codAmount > 0 ? q.isCheapestCod : q.isCheapest));

  const submit = () => {
    if (!selected || weightError) return;
    book.mutate(
      { orderId, courier: selected.courier, weightGrams, pieces: Math.max(1, Number(pieces) || 1), codAmount, fragile },
      {
        onSuccess: (s) => {
          toast.success(`Booked with ${s.courierName} — ${s.trackingNumber}`);
          onBooked?.(s);
          onClose();
        },
        onError: (e) => toast.error(isApiError(e) ? e.message : "Couldn't book the courier"),
      }
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!book.isPending}
      size="lg"
      title={`Book courier · ${orderNumber}`}
      description={
        <span className="inline-flex items-center gap-1">
          <MapPin size={14} aria-hidden /> To {d.destinationCity || "—"}
          {context.pickupAddress ? ` · pickup from ${context.pickupAddress.city}` : ""}
        </span>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={book.isPending}>
            Cancel
          </Button>
          <Button onClick={submit} loading={book.isPending} disabled={!selected || Boolean(weightError) || !context.pickupAddress}>
            {selected ? `Book ${selected.courierName} · ${formatRs(selected.total)}` : "Book courier"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {!context.pickupAddress && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Add your pickup address in{" "}
            <Link href="/dashboard/shipping/settings" className="font-semibold underline">
              shipping settings
            </Link>{" "}
            first.
          </p>
        )}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Weight (kg)" error={weightError} className="col-span-1">
            <TextInput type="number" inputMode="decimal" min={0.1} step={0.1} value={kg} onChange={(e) => setKg(e.target.value)} />
          </Field>
          <Field label="Pieces">
            <TextInput type="number" inputMode="numeric" min={1} max={50} value={pieces} onChange={(e) => setPieces(e.target.value)} />
          </Field>
          <Field label="Cash to collect" hint={codAmount === 0 ? "Prepaid — nothing to collect" : undefined} className="col-span-2">
            <TextInput type="number" inputMode="numeric" min={0} prefix="Rs" value={cod} onChange={(e) => setCod(e.target.value)} />
          </Field>
        </div>
        <Checkbox checked={fragile} onChange={(e) => setFragile(e.target.checked)} label="Fragile" description="Glass, electronics, perfume — handled with care (small extra charge)" />
        <div>
          <p className="mb-2 text-sm font-semibold text-slate-800">Choose courier</p>
          <QuoteCards quotes={quotes} loading={quote.isFetching && !quote.data} selected={selected?.courier ?? null} onSelect={setCourier} cod={codAmount > 0} />
          {selected?.testMode && <p className="mt-2 text-xs text-slate-500">Test mode: no real courier is connected yet, so this booking won&apos;t reach {selected.courierName}.</p>}
        </div>
      </div>
    </Modal>
  );
}
