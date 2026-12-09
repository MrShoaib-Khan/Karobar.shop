"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { apiGet, type QueryParams } from "@/lib/fetcher";
import type { CategoryList, ProductList, ProductStats } from "@/types/product";

export const catalogKeys = {
  products: ["products"] as const,
  list: (params: QueryParams) => ["products", "list", params] as const,
  stats: ["products", "stats"] as const,
  categories: ["categories"] as const,
};

export function useProductList(params: QueryParams) {
  return useQuery({
    queryKey: catalogKeys.list(params),
    queryFn: () => apiGet<ProductList>("/api/products", params),
    placeholderData: keepPreviousData,
  });
}

export function useProductStats() {
  return useQuery({ queryKey: catalogKeys.stats, queryFn: () => apiGet<ProductStats>("/api/products/stats") });
}

export function useCategories() {
  return useQuery({ queryKey: catalogKeys.categories, queryFn: () => apiGet<CategoryList>("/api/categories", { limit: 200 }) });
}

/** Refetch products, stats and categories after any catalog change. */
export function useRefreshCatalog() {
  const qc = useQueryClient();
  return useCallback(() => {
    void qc.invalidateQueries({ queryKey: catalogKeys.products });
    void qc.invalidateQueries({ queryKey: catalogKeys.categories });
  }, [qc]);
}

/** Message for a failed request (ApiError or anything else). */
export function errorMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
