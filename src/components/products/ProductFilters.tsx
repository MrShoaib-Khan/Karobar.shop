"use client";

import { AlertTriangle } from "lucide-react";

import { SearchInput, Select, Tabs, type TabItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Category, ProductStats } from "@/types/product";
import type { ProductSort } from "@/validators/products";

export type StatusTab = "all" | "active" | "draft" | "out_of_stock";

export interface ProductFilterState {
  status: StatusTab;
  search: string;
  categoryId: string;
  lowStock: boolean;
  sort: ProductSort;
}

const SORT_OPTIONS: { value: ProductSort; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "name_asc", label: "Name A–Z" },
  { value: "name_desc", label: "Name Z–A" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "stock_asc", label: "Stock: low to high" },
  { value: "stock_desc", label: "Stock: high to low" },
];

export default function ProductFilters({
  value,
  onChange,
  categories,
  stats,
}: {
  value: ProductFilterState;
  onChange: (patch: Partial<ProductFilterState>) => void;
  categories: Category[];
  stats: ProductStats | undefined;
}) {
  const tabs: TabItem<StatusTab>[] = [
    { value: "all", label: "All", count: stats?.total },
    { value: "active", label: "Active", count: stats?.active },
    { value: "draft", label: "Draft", count: stats?.draft },
    { value: "out_of_stock", label: "Out of stock", count: stats?.outOfStock },
  ];

  return (
    <div className="border-b border-slate-100">
      <div className="px-4 pt-2 sm:px-5">
        <Tabs items={tabs} value={value.status} onChange={(status) => onChange({ status })} ariaLabel="Product status" />
      </div>
      <div className="grid grid-cols-2 gap-2 px-4 py-3 sm:px-5 lg:flex lg:items-center">
        <SearchInput
          defaultValue={value.search}
          onSearch={(search) => onChange({ search })}
          placeholder="Search name or SKU"
          className="col-span-2 lg:max-w-sm"
        />
        <Select
          aria-label="Category"
          value={value.categoryId}
          onChange={(e) => onChange({ categoryId: e.target.value })}
          className="lg:w-48"
        >
          <option value="">All categories</option>
          <option value="none">No category</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.productCount})
            </option>
          ))}
        </Select>
        <Select
          aria-label="Sort"
          value={value.sort}
          onChange={(e) => onChange({ sort: e.target.value as ProductSort })}
          options={SORT_OPTIONS}
          className="lg:w-52"
        />
        <button
          type="button"
          onClick={() => onChange({ lowStock: !value.lowStock })}
          aria-pressed={value.lowStock}
          className={cn(
            "col-span-2 inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-4 text-sm font-semibold transition lg:col-span-1",
            value.lowStock
              ? "border-amber-300 bg-amber-50 text-amber-800"
              : "border-slate-200 bg-white text-slate-600 hover:border-amber-300 hover:text-amber-800"
          )}
        >
          <AlertTriangle size={16} aria-hidden />
          Low stock only
          {stats && stats.lowStock > 0 && (
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", value.lowStock ? "bg-amber-200/70" : "bg-slate-100")}>{stats.lowStock}</span>
          )}
        </button>
      </div>
    </div>
  );
}
