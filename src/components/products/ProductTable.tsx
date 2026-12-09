"use client";

import { ImageIcon, PackagePlus, Pencil, Trash2 } from "lucide-react";
import type { ReactNode } from "react";

import { Badge, Button, ResponsiveTable, StatusBadge, type Column } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Product } from "@/types/product";

import { formatRs } from "./format";

export function ProductThumb({ product, size = "md" }: { product: Pick<Product, "images" | "name">; size?: "sm" | "md" }) {
  const cover = product.images[0];
  const box = size === "sm" ? "h-10 w-10" : "h-12 w-12";
  if (!cover) {
    return (
      <span className={cn(box, "flex shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400")} aria-hidden>
        <ImageIcon size={18} />
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- GridFS files served by our own API
  return <img src={cover.url} alt="" loading="lazy" className={cn(box, "shrink-0 rounded-xl border border-slate-100 bg-slate-50 object-cover")} />;
}

function Price({ product }: { product: Product }) {
  if (product.salePrice == null) return <span className="font-semibold text-slate-900">{formatRs(product.price)}</span>;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
      <span className="font-semibold text-emerald-700">{formatRs(product.salePrice)}</span>
      <span className="text-xs text-slate-400 line-through">{formatRs(product.price)}</span>
    </span>
  );
}

function Stock({ product }: { product: Product }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("font-semibold", product.stockQuantity <= 0 ? "text-red-600" : "text-slate-900")}>{product.stockQuantity.toLocaleString("en-US")}</span>
      {product.isLowStock && <Badge tone="amber">Low</Badge>}
    </span>
  );
}

export default function ProductTable({
  rows,
  loading,
  error,
  onRetry,
  empty,
  onEdit,
  onAdjustStock,
  onDelete,
}: {
  rows: Product[] | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  empty: ReactNode;
  onEdit: (p: Product) => void;
  onAdjustStock: (p: Product) => void;
  onDelete: (p: Product) => void;
}) {
  const columns: Column<Product>[] = [
    {
      key: "product",
      header: "Product",
      primary: true,
      cell: (p) => (
        <span className="flex min-w-0 items-center gap-3">
          <ProductThumb product={p} />
          <span className="min-w-0">
            <span className="block truncate font-semibold text-slate-900">{p.name}</span>
            <span className="block truncate text-xs font-normal text-slate-500">
              {p.sku ?? "No SKU"}
              {p.variants.length > 0 && ` · ${p.variants.map((v) => v.name).join(", ")}`}
            </span>
          </span>
        </span>
      ),
      className: "max-w-[320px]",
    },
    { key: "category", header: "Category", cell: (p) => p.categoryName ?? <span className="text-slate-400">—</span>, hideOnMobile: true },
    { key: "price", header: "Price", cell: (p) => <Price product={p} /> },
    { key: "stock", header: "Stock", cell: (p) => <Stock product={p} /> },
    { key: "status", header: "Status", cell: (p) => <StatusBadge status={p.status} />, hideOnMobile: true },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      hideOnMobile: true,
      align: "right",
      cell: (p) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="secondary" size="sm" icon={<PackagePlus size={15} aria-hidden />} onClick={() => onAdjustStock(p)}>
            Stock
          </Button>
          <Button variant="ghost" size="sm" aria-label={`Edit ${p.name}`} onClick={() => onEdit(p)}>
            <Pencil size={16} aria-hidden />
          </Button>
          <Button variant="ghost" size="sm" aria-label={`Delete ${p.name}`} className="hover:bg-red-50 hover:text-red-600" onClick={() => onDelete(p)}>
            <Trash2 size={16} aria-hidden />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <ResponsiveTable
      columns={columns}
      rows={rows}
      getRowKey={(p) => p.id}
      onRowClick={onEdit}
      loading={loading}
      error={error}
      onRetry={onRetry}
      empty={empty}
      mobileAside={(p) => <StatusBadge status={p.status} />}
      caption="Products"
    />
  );
}
