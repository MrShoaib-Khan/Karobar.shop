"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ME_QUERY_KEY } from "@/hooks/useMe";
import { apiGet } from "@/lib/fetcher";
import type { SellerSettings } from "@/services/settings";

export type { SellerSettings };

export const SETTINGS_QUERY_KEY = ["settings"] as const;

/** The seller's settings snapshot (`GET /api/settings`). */
export function useSettings() {
  return useQuery({ queryKey: SETTINGS_QUERY_KEY, queryFn: () => apiGet<SellerSettings>("/api/settings") });
}

/**
 * A mutation whose response is the new settings snapshot: it replaces the cached settings
 * and refreshes `/api/me` (header name, logo, business name).
 */
export function useSettingsMutation<TInput>(fn: (input: TInput) => Promise<SellerSettings>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (data) => {
      queryClient.setQueryData(SETTINGS_QUERY_KEY, data);
      void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
}
