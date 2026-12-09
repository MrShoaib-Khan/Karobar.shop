"use client";

import { FileUp, FolderTree, PackageSearch, Plus, ShoppingBag } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";

import { Button, Card, ConfirmDialog, EmptyState, PageHeader, Pagination, useToast } from "@/components/ui";
import { apiDelete, apiGet } from "@/lib/fetcher";
import type { Product, ProductDeleteResult } from "@/types/product";
import { PRODUCT_SORTS, type ProductSort } from "@/validators/products";

import CategoriesModal from "./CategoriesModal";
import { errorMessage, useCategories, useProductList, useProductStats, useRefreshCatalog } from "./hooks";
import ImportModal from "./ImportModal";
import ProductFilters, { type ProductFilterState, type StatusTab } from "./ProductFilters";
import ProductFormModal from "./ProductFormModal";
import ProductStats, { type StatFilter } from "./ProductStats";
import ProductTable from "./ProductTable";
import StockAdjustModal from "./StockAdjustModal";

const PAGE_SIZE = 20;
const noopSubscribe = () => () => {};

/** false during SSR/hydration, true after — dialogs opened from the URL wait for it (portals). */
function useMounted() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}
const STATUS_TABS: StatusTab[] = ["all", "active", "draft", "out_of_stock"];

function readFilters(params: URLSearchParams): ProductFilterState & { page: number } {
  const status = params.get("status") as StatusTab | null;
  const sort = params.get("sort") as ProductSort | null;
  return {
    status: status && STATUS_TABS.includes(status) ? status : "all",
    search: params.get("search") ?? "",
    categoryId: params.get("categoryId") ?? "",
    lowStock: params.get("lowStock") === "1",
    sort: sort && (PRODUCT_SORTS as readonly string[]).includes(sort) ? sort : "newest",
    page: Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1),
  };
}

/** The Products page: stats, filters, list, and the add/edit, stock, import and category dialogs. */
export default function ProductsView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = useMemo(() => readFilters(new URLSearchParams(searchParams.toString())), [searchParams]);
  const toast = useToast();
  const refresh = useRefreshCatalog();
  const mounted = useMounted();

  const setFilters = useCallback(
    (patch: Partial<ProductFilterState> & { page?: number }) => {
      const next = { ...filters, page: 1, ...patch };
      const qs = new URLSearchParams();
      if (next.status !== "all") qs.set("status", next.status);
      if (next.search) qs.set("search", next.search);
      if (next.categoryId) qs.set("categoryId", next.categoryId);
      if (next.lowStock) qs.set("lowStock", "1");
      if (next.sort !== "newest") qs.set("sort", next.sort);
      if (next.page > 1) qs.set("page", String(next.page));
      const s = qs.toString();
      router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
    },
    [filters, pathname, router]
  );

  const params = {
    status: filters.status === "all" ? undefined : filters.status,
    search: filters.search || undefined,
    categoryId: filters.categoryId || undefined,
    lowStock: filters.lowStock ? 1 : undefined,
    sort: filters.sort,
    page: filters.page,
    limit: PAGE_SIZE,
  };
  const list = useProductList(params);
  const stats = useProductStats();
  const categories = useCategories();

  // Deep links: ?action=new | import | categories, ?edit=<productId> (e.g. from notifications),
  // ?stock=<productId> (restock dialog).
  const action = searchParams.get("action");
  const stockParam = searchParams.get("stock");
  const editParam = searchParams.get("edit") ?? stockParam;
  const [formOpen, setFormOpen] = useState(action === "new");
  const [editing, setEditing] = useState<Product | null>(null);
  const [stockFor, setStockFor] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState<Product | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(action === "import");
  const [categoriesOpen, setCategoriesOpen] = useState(action === "categories");

  const linked = useQuery({
    queryKey: ["products", "one", editParam],
    queryFn: () => apiGet<{ product: Product }>(`/api/products/${editParam}`),
    enabled: Boolean(editParam),
  });
  const [openedLink, setOpenedLink] = useState<string | null>(null);
  if (editParam && linked.data && openedLink !== editParam) {
    setOpenedLink(editParam);
    if (stockParam) {
      setStockFor(linked.data.product);
    } else {
      setEditing(linked.data.product);
      setFormOpen(true);
    }
  }
  /** Drops ?action / ?edit from the URL once their dialog closes. */
  const closeLinked = () => {
    if (action || editParam) setFilters({ page: filters.page });
  };
  // Bumped to remount the (uncontrolled) search box when filters are cleared.
  const [filterKey, setFilterKey] = useState(0);
  const clearFilters = (patch: Partial<ProductFilterState> = {}) => {
    setFilterKey((k) => k + 1);
    setFilters({ status: "all", search: "", categoryId: "", lowStock: false, ...patch });
  };

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };
  const openEdit = (p: Product) => {
    setEditing(p);
    setFormOpen(true);
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeletingBusy(true);
    try {
      const res = await apiDelete<ProductDeleteResult>(`/api/products/${deleting.id}`);
      toast.success(res.archived ? "Product archived" : "Product deleted", res.archived ? "It's in past orders, so we kept it for your records." : deleting.name);
      if (editing?.id === deleting.id) setFormOpen(false);
      setDeleting(null);
      refresh();
    } catch (e) {
      toast.error("Couldn't delete the product", errorMessage(e));
    } finally {
      setDeletingBusy(false);
    }
  };

  const hasFilters = filters.status !== "all" || Boolean(filters.search) || Boolean(filters.categoryId) || filters.lowStock;
  const brandNew = !hasFilters && stats.data?.total === 0;
  const statSelected: StatFilter | null = filters.lowStock
    ? "low"
    : filters.status === "out_of_stock"
      ? "out"
      : filters.status === "active"
        ? "active"
        : !hasFilters
          ? "all"
          : null;

  const onStat = (s: StatFilter) => {
    if (s === "all") clearFilters();
    if (s === "active") setFilters({ status: "active", lowStock: false });
    if (s === "low") setFilters({ status: "all", lowStock: true });
    if (s === "out") setFilters({ status: "out_of_stock", lowStock: false });
  };

  const empty = brandNew ? (
    <EmptyState
      icon={ShoppingBag}
      title="Add your first product"
      description="Products you add here can be ordered by customers and shared by your AI agent on WhatsApp and Instagram."
      action={
        <>
          <Button icon={<Plus size={18} aria-hidden />} onClick={openNew}>
            Add your first product
          </Button>
          <Button variant="secondary" icon={<FileUp size={18} aria-hidden />} onClick={() => setImportOpen(true)}>
            Import from CSV
          </Button>
        </>
      }
    />
  ) : (
    <EmptyState
      icon={PackageSearch}
      title="No products match"
      description="Try a different search or clear the filters."
      action={
        <Button variant="secondary" onClick={() => clearFilters()}>
          Clear filters
        </Button>
      }
    />
  );

  return (
    <>
      <PageHeader
        title="Products"
        description="Everything you sell — prices, photos and stock in one place."
        actions={
          <>
            <Button variant="secondary" icon={<FolderTree size={18} aria-hidden />} onClick={() => setCategoriesOpen(true)}>
              Categories
            </Button>
            <Button variant="secondary" icon={<FileUp size={18} aria-hidden />} onClick={() => setImportOpen(true)}>
              Import
            </Button>
            <Button icon={<Plus size={18} aria-hidden />} onClick={openNew} className="basis-full sm:basis-auto">
              Add product
            </Button>
          </>
        }
      />

      {!brandNew && <ProductStats stats={stats.data} loading={stats.isLoading} selected={statSelected} onSelect={onStat} />}

      <Card className="overflow-hidden">
        {!brandNew && (
          <ProductFilters
            key={filterKey}
            value={filters}
            onChange={setFilters}
            categories={categories.data?.items ?? []}
            stats={stats.data}
          />
        )}
        <ProductTable
          rows={list.data?.items}
          loading={list.isLoading || list.isFetching}
          error={list.error}
          onRetry={() => list.refetch()}
          empty={empty}
          onEdit={openEdit}
          onAdjustStock={setStockFor}
          onDelete={setDeleting}
        />
        {list.data && list.data.total > 0 && (
          <div className="border-t border-slate-100">
            <Pagination
              page={list.data.page}
              totalPages={list.data.totalPages}
              total={list.data.total}
              limit={list.data.limit}
              onPageChange={(page) => {
                setFilters({ page });
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            />
          </div>
        )}
      </Card>

      <ProductFormModal
        open={formOpen && mounted}
        product={editing}
        categories={categories.data?.items ?? []}
        covered={Boolean(stockFor) || Boolean(deleting)}
        onClose={() => {
          setFormOpen(false);
          closeLinked();
        }}
        onAdjustStock={setStockFor}
        onDelete={setDeleting}
      />
      <StockAdjustModal
        product={stockFor}
        onClose={() => {
          setStockFor(null);
          if (stockParam) closeLinked();
        }}
        onSaved={(p) => {
          if (editing?.id === p.id) setEditing(p);
        }}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Delete ${deleting?.name ?? "this product"}?`}
        description="It will be removed from your list and customers can't order it. Products that are in past orders are kept for your records."
        confirmLabel="Delete product"
        tone="danger"
        loading={deletingBusy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
      <ImportModal
        open={importOpen && mounted}
        onClose={() => {
          setImportOpen(false);
          closeLinked();
        }}
      />
      <CategoriesModal
        open={categoriesOpen && mounted}
        onClose={() => {
          setCategoriesOpen(false);
          closeLinked();
        }}
      />
    </>
  );
}
