"use client";

import { FileSpreadsheet, ListChecks, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { Badge, Button, Checkbox, Field, Modal, Select, TextInput, useToast } from "@/components/ui";
import { COURIERS, COURIER_INFO, type Courier } from "@/constants/couriers";
import { cn } from "@/lib/cn";
import { formatDate, formatRs, pkToday } from "@/services/orders/format";
import type { LedgerEntryDTO, RemittancePreviewDTO } from "@/types/payments";

import { fieldErr, FormAlert } from "../settings/formBits";

import { usePreviewRemittance, useRecordRemittance, type RemittanceBody } from "./hooks";
import { REMITTANCE_RESULT } from "./labels";

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 8);

function PreviewTable({ preview }: { preview: RemittancePreviewDTO }) {
  const t = preview.totals;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {(["matched", "short", "over", "extra", "missing"] as const).map((k) =>
          t[k] > 0 ? (
            <Badge key={k} tone={REMITTANCE_RESULT[k].tone}>
              {t[k]} {REMITTANCE_RESULT[k].label.toLowerCase()}
            </Badge>
          ) : null
        )}
      </div>
      <ul className="max-h-[40dvh] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 text-sm">
        {preview.lines.map((l) => (
          <li key={l.id} className="flex items-center justify-between gap-3 px-3 py-2">
            <div className="min-w-0">
              <p className="truncate font-medium text-slate-900">{l.orderNumber ?? l.trackingNumber ?? "Parcel"}</p>
              <p className="truncate text-xs text-slate-500">
                {l.trackingNumber}
                {l.result !== "extra" && ` · expected ${formatRs(l.expected)}`}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="font-semibold tabular-nums text-slate-900">{formatRs(l.received)}</p>
              <Badge tone={REMITTANCE_RESULT[l.result].tone}>{REMITTANCE_RESULT[l.result].label}</Badge>
            </div>
          </li>
        ))}
      </ul>
      {preview.csvErrors.length > 0 && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Skipped {preview.csvErrors.length} row{preview.csvErrors.length === 1 ? "" : "s"}: {preview.csvErrors.slice(0, 3).map((e) => `row ${e.row} — ${e.message}`).join("; ")}
        </p>
      )}
      {preview.totalDifference !== null && preview.totalDifference !== 0 && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
          The total you entered is {formatRs(Math.abs(preview.totalDifference))} {preview.totalDifference > 0 ? "more" : "less"} than the statement lines.
        </p>
      )}
    </div>
  );
}

/** Record money a courier paid you: pick parcels, or upload the courier's statement CSV (tracking number + amount). */
export default function RemittanceModal({ parcels, onClose }: { parcels: LedgerEntryDTO[]; onClose: () => void }) {
  const toast = useToast();
  // Start with the courier that owes the most.
  const busiest = useMemo(() => {
    const owed = new Map<Courier, number>();
    for (const p of parcels) if (p.courier) owed.set(p.courier, (owed.get(p.courier) ?? 0) + p.outstanding);
    return [...owed].sort((a, b) => b[1] - a[1])[0]?.[0];
  }, [parcels]);
  const [courier, setCourier] = useState<Courier>(busiest ?? "postex");
  const [date, setDate] = useState(pkToday());
  const [reference, setReference] = useState("");
  const [mode, setMode] = useState<"pick" | "csv">(parcels.length ? "pick" : "csv");
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [csv, setCsv] = useState<{ name: string; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const preview = usePreviewRemittance();
  const record = useRecordRemittance();

  const courierParcels = parcels.filter((p) => p.courier === courier);
  const pickedLines = Object.entries(picked).map(([ledgerEntryId, amount]) => ({ ledgerEntryId, amount: Number(amount || 0) }));
  const pickedTotal = pickedLines.reduce((n, l) => n + l.amount, 0);

  const body = (): RemittanceBody => ({
    courier,
    remittedAt: date,
    reference: reference.trim() || undefined,
    ...(mode === "pick" ? { lines: pickedLines } : { csv: csv?.text ?? "" }),
  });

  const reset = () => {
    preview.reset();
    record.reset();
  };

  const onFile = async (file: File | undefined) => {
    reset();
    if (!file) return;
    if (file.size > 500_000) return toast.error("That file is too big (max 500 KB)");
    const text = await file.text();
    setCsv({ name: file.name, text });
    preview.mutate({ courier, remittedAt: date, reference: reference || undefined, csv: text });
  };

  const save = () =>
    record.mutate(body(), {
      onSuccess: (r) => {
        toast.success(r.openIssues > 0 ? `Saved ${formatRs(r.amount)} — ${r.openIssues} parcel${r.openIssues === 1 ? "" : "s"} need follow-up` : `Saved ${formatRs(r.amount)} from ${COURIER_INFO[r.courier].name}`);
        onClose();
      },
    });

  const canSave = mode === "pick" ? pickedLines.length > 0 : Boolean(csv && preview.data && preview.data.lines.length);
  const total = mode === "pick" ? pickedTotal : preview.data?.totals.received ?? 0;

  return (
    <Modal
      open
      onClose={onClose}
      dismissible={!record.isPending}
      size="lg"
      title="Record courier payment"
      description="Money a courier sent you for cash-on-delivery parcels."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={record.isPending}>
            Cancel
          </Button>
          <Button onClick={save} loading={record.isPending} disabled={!canSave}>
            Save {total ? formatRs(total) : "payment"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Courier" required>
            <Select
              value={courier}
              onChange={(e) => {
                setCourier(e.target.value as Courier);
                setPicked({});
                setCsv(null);
                reset();
              }}
              options={COURIERS.map((c) => ({ value: c, label: COURIER_INFO[c].name }))}
            />
          </Field>
          <Field label="Date received" required error={fieldErr(record.error, "remittedAt")}>
            <TextInput type="date" value={date} max={pkToday()} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Reference" hint="Cheque / transfer no." error={fieldErr(record.error, "reference")}>
            <TextInput value={reference} onChange={(e) => setReference(e.target.value)} maxLength={120} placeholder="Optional" />
          </Field>
        </div>

        <div role="tablist" aria-label="How to record" className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
          {(
            [
              ["pick", "Pick parcels", ListChecks],
              ["csv", "Upload statement", FileSpreadsheet],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              onClick={() => {
                setMode(value);
                reset();
              }}
              className={cn("flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition", mode === value ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600")}
            >
              <Icon size={16} aria-hidden />
              {label}
            </button>
          ))}
        </div>

        {mode === "pick" ? (
          courierParcels.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">No COD parcels waiting with {COURIER_INFO[courier].name}.</p>
          ) : (
            <ul className="max-h-[42dvh] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
              {courierParcels.map((p) => {
                const on = p.id in picked;
                return (
                  <li key={p.id} className={cn("flex items-center gap-3 px-3 py-1.5", on && "bg-emerald-50/50")}>
                    <Checkbox
                      className="min-w-0 flex-1"
                      checked={on}
                      onChange={(e) =>
                        setPicked((cur) => {
                          const next = { ...cur };
                          if (e.target.checked) next[p.id] = String(p.outstanding);
                          else delete next[p.id];
                          return next;
                        })
                      }
                      label={
                        <span className="flex items-center gap-2">
                          {p.orderNumber ?? p.trackingNumber ?? "Parcel"}
                          {p.overdue && <Badge tone="red">Late</Badge>}
                        </span>
                      }
                      description={`${p.trackingNumber ?? "No tracking"} · due ${formatDate(p.dueAt)} · ${formatRs(p.outstanding)}`}
                    />
                    {on && (
                      <div className="w-28 shrink-0">
                        <TextInput aria-label={`Amount paid for ${p.orderNumber}`} inputMode="numeric" prefix="Rs" value={picked[p.id]} onChange={(e) => setPicked((cur) => ({ ...cur, [p.id]: digits(e.target.value) }))} className="h-10" />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )
        ) : (
          <div className="space-y-3">
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 px-4 py-6 text-sm text-slate-600 transition hover:border-emerald-300 hover:bg-emerald-50/40"
            >
              <Upload size={20} className="text-emerald-600" aria-hidden />
              <span className="font-semibold text-slate-800">{csv ? csv.name : "Choose the courier's CSV statement"}</span>
              <span className="text-xs text-slate-500">Needs a tracking number column and an amount column</span>
            </button>
            {preview.isPending && <p className="text-sm text-slate-500">Matching parcels…</p>}
            {preview.data && <PreviewTable preview={preview.data} />}
            <FormAlert error={preview.error} />
          </div>
        )}
        <FormAlert error={record.error} fields={["remittedAt", "reference"]} />
      </div>
    </Modal>
  );
}
