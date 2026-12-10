"use client";

import { useMutation, useQuery } from "@tanstack/react-query";

import { useToast } from "@/components/ui";
import { apiGet, apiPost, isApiError } from "@/lib/fetcher";
import type { SellerStatus, SwitcherItem } from "@/services/admin/sellers";

export { formatRs, displayPhone, formatDate, formatDateTime } from "@/services/orders/format";

export interface AdminMe {
  admin: { id: string; fullName: string; email: string | null };
  viewing: { id: string; businessName: string } | null;
}

export function useAdminMe() {
  return useQuery({ queryKey: ["admin", "me"], queryFn: () => apiGet<AdminMe>("/api/admin/me"), staleTime: 5 * 60_000, retry: false });
}

/** Switch into a seller account: new 2h session, then the seller's dashboard. */
export function useSwitchInto() {
  const toast = useToast();
  return useMutation({
    mutationFn: (sellerId: string) => apiPost<{ seller: { businessName: string }; redirectTo: string }>("/api/admin/impersonate", { sellerId }),
    onSuccess: (data) => {
      window.location.assign(data.redirectTo || "/dashboard");
    },
    onError: (error) => toast.error("Couldn't switch in", isApiError(error) ? error.message : undefined),
  });
}

export function useSellerSearch(q: string, enabled = true) {
  return useQuery({
    queryKey: ["admin", "seller-search", q],
    queryFn: () => apiGet<{ recent: boolean; items: SwitcherItem[] }>("/api/admin/sellers/search", { q }),
    enabled,
    staleTime: 15_000,
    placeholderData: (prev) => prev,
  });
}

export const SELLER_STATUS_BADGE: Record<SellerStatus, { tone: "green" | "red" | "amber" | "gray"; label: string }> = {
  active: { tone: "green", label: "Active" },
  suspended: { tone: "red", label: "Suspended" },
  deletion_requested: { tone: "amber", label: "Wants deletion" },
  deleted: { tone: "gray", label: "Deleted" },
  inactive: { tone: "gray", label: "Inactive" },
};

/** "Rs 12.4k" for tight spots (cards on phones, chart axes). */
export function compactRs(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 10_000_000) return `Rs ${(n / 10_000_000).toFixed(1).replace(/\.0$/, "")} cr`;
  if (abs >= 100_000) return `Rs ${(n / 100_000).toFixed(1).replace(/\.0$/, "")} lakh`;
  if (abs >= 1_000) return `Rs ${(n / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  return `Rs ${Math.round(n)}`;
}

/** Today as YYYY-MM-DD in Pakistan (for date inputs). */
export function pkTodayInput(offsetDays = 0): string {
  return new Date(Date.now() + offsetDays * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
}
