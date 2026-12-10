"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiGet, apiPost } from "@/lib/fetcher";
import type { SerializedUser } from "@/models/User";

export interface MeResponse {
  user: SerializedUser;
  impersonating: { adminId: string; adminName: string } | null;
  sessionExpiresAt: string;
}

export const ME_QUERY_KEY = ["me"] as const;

/** The logged-in user (+ business profile) from /api/me. */
export function useMe() {
  return useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: () => apiGet<MeResponse>("/api/me"),
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/** Logs out and sends the user to the login page. */
export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiPost("/api/auth/logout"),
    onSettled: () => {
      queryClient.clear();
      window.location.replace("/auth/login");
    },
  });
}

/** Ends an admin impersonation session and returns to /admin. */
export function useStopImpersonation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiPost<{ redirectTo: string }>("/api/admin/impersonate/stop"),
    onSuccess: (data) => {
      queryClient.clear();
      window.location.replace(data.redirectTo ?? "/admin");
    },
  });
}
