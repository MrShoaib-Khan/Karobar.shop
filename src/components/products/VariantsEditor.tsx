"use client";

import { Plus, Trash2 } from "lucide-react";

import { Button, Field, TextInput } from "@/components/ui";
import { PRODUCT_MAX_VARIANTS } from "@/validators/products";

export interface VariantRow {
  key: string;
  name: string;
  /** Comma-separated in the form, e.g. "S, M, L". */
  options: string;
  priceModifier: string;
}

let seq = 0;
export const newVariantRow = (v?: Partial<VariantRow>): VariantRow => ({ key: `v-${++seq}`, name: "", options: "", priceModifier: "", ...v });

export const splitOptions = (value: string) =>
  value
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

const SUGGESTIONS = [
  { name: "Size", options: "S, M, L, XL" },
  { name: "Color", options: "Black, White" },
  { name: "Weight", options: "250g, 500g, 1kg" },
];

/** Simple variants: a name, its options (comma separated) and an extra price. */
export default function VariantsEditor({
  rows,
  onChange,
  errors,
}: {
  rows: VariantRow[];
  onChange: (rows: VariantRow[]) => void;
  errors: (path: string) => string | undefined;
}) {
  const update = (key: string, patch: Partial<VariantRow>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const unused = SUGGESTIONS.filter((s) => !rows.some((r) => r.name.trim().toLowerCase() === s.name.toLowerCase()));

  return (
    <div className="space-y-3">
      {rows.length === 0 && (
        <p className="text-sm text-slate-500">Does this product come in sizes, colours or weights? Add them so customers can choose.</p>
      )}
      {rows.map((row, i) => {
        const options = splitOptions(row.options);
        return (
          <div key={row.key} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_2fr_1fr]">
              <Field label="Name" error={errors(`variants.${i}.name`)}>
                <TextInput value={row.name} onChange={(e) => update(row.key, { name: e.target.value })} placeholder="Size" maxLength={40} />
              </Field>
              <Field label="Extra price" error={errors(`variants.${i}.priceModifier`)} className="sm:order-last">
                <TextInput
                  prefix="Rs"
                  inputMode="numeric"
                  value={row.priceModifier}
                  onChange={(e) => update(row.key, { priceModifier: e.target.value.replace(/[^\d-]/g, "") })}
                  placeholder="0"
                />
              </Field>
              <Field label="Options" hint="Separate with commas" error={errors(`variants.${i}.options`)} className="col-span-2 sm:col-span-1">
                <TextInput value={row.options} onChange={(e) => update(row.key, { options: e.target.value })} placeholder="S, M, L" />
              </Field>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap gap-1">
                {options.slice(0, 12).map((o, j) => (
                  <span key={`${o}-${j}`} className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200">
                    {o}
                  </span>
                ))}
              </div>
              <Button variant="ghost" size="sm" icon={<Trash2 size={14} aria-hidden />} onClick={() => onChange(rows.filter((r) => r.key !== row.key))} className="shrink-0 hover:text-red-600">
                Remove
              </Button>
            </div>
          </div>
        );
      })}
      {errors("variants") && (
        <p role="alert" className="text-xs font-medium text-red-600">
          {errors("variants")}
        </p>
      )}
      {rows.length < PRODUCT_MAX_VARIANTS && (
        <div className="flex flex-wrap gap-2">
          {unused.slice(0, rows.length ? 0 : 3).map((s) => (
            <Button key={s.name} variant="secondary" size="sm" icon={<Plus size={14} aria-hidden />} onClick={() => onChange([...rows, newVariantRow({ name: s.name, options: s.options })])}>
              {s.name}
            </Button>
          ))}
          <Button variant="secondary" size="sm" icon={<Plus size={14} aria-hidden />} onClick={() => onChange([...rows, newVariantRow()])}>
            {rows.length ? "Add another variant" : "Other"}
          </Button>
        </div>
      )}
    </div>
  );
}
