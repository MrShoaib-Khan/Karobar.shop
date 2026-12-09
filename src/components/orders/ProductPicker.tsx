"use client";

import { useQuery } from "@tanstack/react-query";
import { Check, PackageSearch, Plus } from "lucide-react";
import { useState } from "react";

import { Button, Modal, SearchInput, SkeletonList } from "@/components/ui";
import { apiGet, isApiError } from "@/lib/fetcher";
import { cn } from "@/lib/cn";
import { formatRs } from "@/services/orders/format";

import { QtyStepper, Thumb } from "./bits";

/** `GET /api/products` item (contract with the products module). */
export interface PickerProduct {
  id: string;
  name: string;
  sku?: string | null;
  price: number;
  salePrice?: number | null;
  effectivePrice?: number;
  images?: { id: string; url: string }[];
  variants?: { name: string; options: string[]; priceModifier: number }[];
  stockQuantity: number;
  status: string;
}

export interface CartLine {
  /** productId + options */
  key: string;
  productId: string;
  name: string;
  sku: string | null;
  imageUrl: string | null;
  variantSelection: { name: string; option: string }[];
  unitPrice: number;
  quantity: number;
  /** Stock when picked (undefined for lines already on an order). */
  stock?: number;
}

export function cartKey(productId: string, selection: { name: string; option: string }[]) {
  return `${productId}|${selection.map((s) => `${s.name}=${s.option}`).join("&")}`;
}

function basePrice(p: PickerProduct) {
  return p.effectivePrice ?? p.salePrice ?? p.price;
}

function priceFor(p: PickerProduct, selection: { name: string }[]) {
  return selection.reduce((sum, s) => sum + (p.variants?.find((v) => v.name === s.name)?.priceModifier ?? 0), basePrice(p));
}

export function stockText(stock: number): { text: string; tone: string } {
  if (stock <= 0) return { text: "Out of stock", tone: "text-red-600" };
  if (stock <= 5) return { text: `Only ${stock} left`, tone: "text-amber-700" };
  return { text: `${stock} in stock`, tone: "text-emerald-700" };
}

/**
 * Search the catalogue and add lines. `inCart(productId)` is the quantity already picked
 * (so the stock hint and limits stay honest).
 */
export default function ProductPicker({ onAdd, inCart }: { onAdd: (line: CartLine) => void; inCart: (productId: string) => number }) {
  const [search, setSearch] = useState("");
  const [choosing, setChoosing] = useState<PickerProduct | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);

  const products = useQuery({
    queryKey: ["products", "picker", search],
    queryFn: () => apiGet<{ items: PickerProduct[] }>("/api/products", { search: search || undefined, status: "active", limit: 12 }),
    retry: false,
    staleTime: 15_000,
  });

  const unavailable = isApiError(products.error) && (products.error.status === 404 || products.error.status === 405);

  const add = (p: PickerProduct, selection: { name: string; option: string }[], quantity: number) => {
    onAdd({
      key: cartKey(p.id, selection),
      productId: p.id,
      name: p.name,
      sku: p.sku ?? null,
      imageUrl: p.images?.[0]?.url ?? null,
      variantSelection: selection,
      unitPrice: priceFor(p, selection),
      quantity,
      stock: p.stockQuantity,
    });
    setJustAdded(p.id);
    window.setTimeout(() => setJustAdded((v) => (v === p.id ? null : v)), 1500);
  };

  const pick = (p: PickerProduct) => {
    if (p.variants?.length) setChoosing(p);
    else add(p, [], 1);
  };

  return (
    <div className="space-y-3">
      <SearchInput onSearch={setSearch} placeholder="Search products by name or SKU" ariaLabel="Search products" />

      {unavailable ? (
        <div className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center">
          <PackageSearch size={24} className="mx-auto text-slate-400" aria-hidden />
          <p className="mt-2 text-sm font-semibold text-slate-800">Your product list isn&apos;t available yet</p>
          <p className="mt-0.5 text-sm text-slate-500">Add products on the Products page, then come back to create the order.</p>
        </div>
      ) : products.isLoading ? (
        <SkeletonList rows={3} />
      ) : products.error ? (
        <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          Couldn&apos;t load products.{" "}
          <button type="button" className="font-semibold underline" onClick={() => void products.refetch()}>
            Try again
          </button>
        </div>
      ) : !products.data?.items.length ? (
        <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-500">
          {search ? `No products match "${search}".` : "No active products yet. Add products first."}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
          {products.data.items.map((p) => {
            const left = p.stockQuantity - inCart(p.id);
            const stock = stockText(left);
            const added = justAdded === p.id;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={left <= 0}
                  onClick={() => pick(p)}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition hover:bg-emerald-50/50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Thumb src={p.images?.[0]?.url} alt="" size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-900">{p.name}</span>
                    <span className="block truncate text-xs">
                      <span className="font-semibold text-slate-700">{formatRs(basePrice(p))}</span>
                      {p.variants?.length ? <span className="text-slate-500"> · {p.variants.map((v) => v.name).join(", ")}</span> : null}
                      <span className={cn("ml-1", stock.tone)}> · {stock.text}</span>
                    </span>
                  </span>
                  <span
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                      added ? "bg-emerald-600 text-white" : "bg-emerald-50 text-emerald-700"
                    )}
                    aria-hidden
                  >
                    {added ? <Check size={18} /> : <Plus size={18} />}
                  </span>
                  <span className="sr-only">{added ? "Added" : "Add"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {choosing && (
        <VariantSheet
          product={choosing}
          available={choosing.stockQuantity - inCart(choosing.id)}
          onClose={() => setChoosing(null)}
          onAdd={(selection, qty) => {
            add(choosing, selection, qty);
            setChoosing(null);
          }}
        />
      )}
    </div>
  );
}

function VariantSheet({
  product,
  available,
  onClose,
  onAdd,
}: {
  product: PickerProduct;
  available: number;
  onClose: () => void;
  onAdd: (selection: { name: string; option: string }[], quantity: number) => void;
}) {
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [qty, setQty] = useState(1);
  const variants = product.variants ?? [];
  const missing = variants.filter((v) => !chosen[v.name]);
  const selection = variants.filter((v) => chosen[v.name]).map((v) => ({ name: v.name, option: chosen[v.name] }));

  return (
    <Modal
      open
      onClose={onClose}
      title={product.name}
      description={`${formatRs(priceFor(product, selection))} each · ${stockText(available).text}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onAdd(selection, qty)} disabled={missing.length > 0 || available <= 0}>
            {missing.length ? `Choose ${missing[0].name.toLowerCase()}` : `Add ${qty} · ${formatRs(priceFor(product, selection) * qty)}`}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {variants.map((v) => (
          <fieldset key={v.name}>
            <legend className="mb-2 text-sm font-semibold text-slate-800">
              {v.name}
              {v.priceModifier ? <span className="ml-1 font-normal text-slate-500">({v.priceModifier > 0 ? "+" : "−"}{formatRs(Math.abs(v.priceModifier))})</span> : null}
            </legend>
            <div className="flex flex-wrap gap-2">
              {v.options.map((o) => {
                const selected = chosen[v.name] === o;
                return (
                  <button
                    key={o}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setChosen((c) => ({ ...c, [v.name]: o }))}
                    className={cn(
                      "h-11 min-w-11 rounded-xl border px-4 text-sm font-semibold transition",
                      selected ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-emerald-300"
                    )}
                  >
                    {o}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-semibold text-slate-800">Quantity</span>
          <QtyStepper value={qty} onChange={setQty} max={Math.max(1, available)} />
        </div>
      </div>
    </Modal>
  );
}
