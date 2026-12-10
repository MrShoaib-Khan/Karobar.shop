"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiGet, apiPatch, apiPost, apiPut, withQuery } from "@/lib/fetcher";
import type { NotificationDTO, NotificationGroup, NotificationListDTO, NotificationPrefsDTO } from "@/services/notifications/types";

export type { NotificationDTO, NotificationGroup, NotificationListDTO, NotificationPrefsDTO };

export const NOTIFICATIONS_KEY = ["notifications"] as const;

/** Latest 10 + unread count for the bell. Polls every 30 s while the tab is visible. */
export function useBellNotifications() {
  return useQuery({
    queryKey: [...NOTIFICATIONS_KEY, "bell"],
    queryFn: () => apiGet<NotificationListDTO>("/api/notifications", { limit: 10 }),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 10_000,
  });
}

export function useNotificationList(params: { page: number; filter: "all" | "unread"; group?: NotificationGroup }) {
  return useQuery({
    queryKey: [...NOTIFICATIONS_KEY, "list", params.page, params.filter, params.group ?? ""],
    queryFn: () => apiGet<NotificationListDTO>(withQuery("/api/notifications", { page: params.page, limit: 20, filter: params.filter, group: params.group })),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
}

/** Marks one read (optimistically in every cached list) and refreshes counts. */
export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, read = true }: { id: string; read?: boolean }) => apiPatch<{ notification: NotificationDTO; unread: number }>(`/api/notifications/${id}`, { read }),
    onMutate: ({ id, read = true }) => {
      qc.setQueriesData<NotificationListDTO>({ queryKey: NOTIFICATIONS_KEY }, (old) => {
        if (!old?.items) return old;
        const hit = old.items.find((n) => n.id === id);
        if (!hit || hit.read === read) return old;
        return { ...old, unread: Math.max(0, old.unread + (read ? -1 : 1)), items: old.items.map((n) => (n.id === id ? { ...n, read } : n)) };
      });
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }),
  });
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (group?: NotificationGroup) => apiPost<{ updated: number; unread: number }>("/api/notifications/read-all", group ? { group } : {}),
    onMutate: () => {
      qc.setQueriesData<NotificationListDTO>({ queryKey: NOTIFICATIONS_KEY }, (old) => (old?.items ? { ...old, unread: 0, items: old.items.map((n) => ({ ...n, read: true })) } : old));
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }),
  });
}

export const PREFS_KEY = ["notifications-prefs"] as const;

export function useNotificationPrefs() {
  return useQuery({ queryKey: PREFS_KEY, queryFn: () => apiGet<NotificationPrefsDTO>("/api/notifications/preferences") });
}

export function useSaveNotificationPrefs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email?: Partial<Record<NotificationGroup, boolean>>; dailyDigest?: boolean }) => apiPut<NotificationPrefsDTO>("/api/notifications/preferences", body),
    onSuccess: (data) => qc.setQueryData(PREFS_KEY, data),
  });
}
