"use client";

import { ArrowLeft, Calculator } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { Card, CardBody, CardHeader, Checkbox, EmptyState, ErrorState, Field, PageHeader, TextInput } from "@/components/ui";

import { CityInput } from "./CityInput";
import { formatKg } from "./format";
import { useQuote, useShippingSettings } from "./hooks";
import { QuoteCards } from "./QuoteCards";

function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const num = (v: string) => (v.trim() === "" ? 0 : Number(v));

/** Compare couriers for a parcel before booking: city, weight, box size, cash to collect. */
export default function RateCalculator() {
  const search = useSearchParams();
  const initialTo = search.get("to") ?? "";
  const settings = useShippingSettings();
  const [fromInput, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState(initialTo);
  const [kg, setKg] = useState(search.get("kg") ?? "0.5");
  const [cod, setCod] = useState("2500");
  const [size, setSize] = useState({ l: "", w: "", h: "" });
  const [fragile, setFragile] = useState(false);

  const from = fromInput ?? settings.data?.pickupAddress?.city ?? "";

  const weightGrams = Math.round(num(kg) * 1000);
  const dims = num(size.l) > 0 && num(size.w) > 0 && num(size.h) > 0 ? { lengthCm: num(size.l), widthCm: num(size.w), heightCm: num(size.h) } : null;
  const params = useDebounced(
    useMemo(() => (to.trim().length >= 2 && weightGrams > 0 ? { originCity: from || undefined, destinationCity: to, weightGrams, codAmount: Math.max(0, Math.round(num(cod))), fragile, dimensionsCm: dims } : null), [from, to, weightGrams, cod, fragile, dims?.lengthCm, dims?.widthCm, dims?.heightCm]) // eslint-disable-line react-hooks/exhaustive-deps
  );
  const quote = useQuote(params);
  const result = quote.data;
  const chargeable = result?.quotes.find((q) => q.available)?.chargeableWeightGrams;

  return (
    <>
      <PageHeader
        backLink={
          <Link href="/dashboard/shipping" className="inline-flex min-h-11 items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800">
            <ArrowLeft size={16} aria-hidden /> Shipping
          </Link>
        }
        title="Check courier rates"
        description="Compare TCS, Leopards, M&P, PostEx and Trax for any parcel. Prices include delivery, cash collection, fuel and tax."
      />
      <div className="grid gap-4 lg:grid-cols-5 lg:items-start">
        <Card className="lg:col-span-2">
          <CardHeader title="Parcel" />
          <CardBody className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <Field label="From (pickup city)" hint={settings.data?.pickupAddress ? undefined : "Set your pickup address in shipping settings"}>
                <CityInput value={from} onChange={setFrom} placeholder="e.g. Lahore" />
              </Field>
              <Field label="To (customer's city)" required>
                <CityInput value={to} onChange={setTo} placeholder="e.g. Karachi, Pindi, Isb" />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Weight (kg)" required>
                <TextInput type="number" inputMode="decimal" min={0.1} step={0.1} value={kg} onChange={(e) => setKg(e.target.value)} />
              </Field>
              <Field label="Cash to collect" hint="0 if prepaid">
                <TextInput type="number" inputMode="numeric" min={0} prefix="Rs" value={cod} onChange={(e) => setCod(e.target.value)} />
              </Field>
            </div>
            <fieldset>
              <legend className="mb-1.5 text-sm font-semibold text-slate-800">Box size (cm) — optional</legend>
              <div className="grid grid-cols-3 gap-2">
                {(["l", "w", "h"] as const).map((k) => (
                  <TextInput key={k} type="number" inputMode="numeric" min={0} placeholder={{ l: "Length", w: "Width", h: "Height" }[k]} aria-label={{ l: "Length (cm)", w: "Width (cm)", h: "Height (cm)" }[k]} value={size[k]} onChange={(e) => setSize((s) => ({ ...s, [k]: e.target.value }))} />
                ))}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">Big light boxes are charged by size: L × W × H ÷ 5000.</p>
            </fieldset>
            <Checkbox checked={fragile} onChange={(e) => setFragile(e.target.checked)} label="Fragile" description="Glass, electronics, perfume" />
          </CardBody>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader
            title="Couriers"
            description={
              result?.destination
                ? `${result.origin?.name ?? "?"} → ${result.destination.name}${result.destination.isRemote ? " (remote area)" : ""}${chargeable ? ` · charged as ${formatKg(chargeable)}` : ""}`
                : undefined
            }
          />
          <CardBody>
            {!params ? (
              <EmptyState icon={Calculator} title="Enter the customer's city" description="Prices for every courier appear here, cheapest first." className="py-8" />
            ) : quote.isError && !result ? (
              <ErrorState onRetry={() => void quote.refetch()} />
            ) : (
              <QuoteCards quotes={result?.quotes} loading={quote.isFetching} cod={num(cod) > 0} />
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
