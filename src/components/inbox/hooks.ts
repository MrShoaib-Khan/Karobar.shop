"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { ConversationDetailDTO, ConversationListDTO, InboxSummaryDTO, MessageDTO, MessagesPageDTO } from "@/lib/channels/dto";
import { useMe } from "@/hooks/useMe";
import { apiGet, apiPatch, apiPost } from "@/lib/fetcher";

/** New messages show up within 5 seconds while the tab is visible (TanStack pauses polling in background tabs). */
export const POLL_MS = 5000;

export interface ConversationListParams {
  search?: string;
  channel?: string;
  filter?: string;
  limit?: number;
}

export const inboxKeys = {
  all: ["inbox"] as const,
  list: (p: ConversationListParams) => ["inbox", "list", p] as const,
  detail: (id: string) => ["inbox", "detail", id] as const,
  messages: (id: string, limit: number) => ["inbox", "messages", id, limit] as const,
  summary: ["inbox", "summary"] as const,
};

export function useConversations(params: ConversationListParams) {
  return useQuery({
    queryKey: inboxKeys.list(params),
    queryFn: () => apiGet<ConversationListDTO>("/api/conversations", { ...params }),
    placeholderData: keepPreviousData,
    refetchInterval: POLL_MS,
  });
}

export function useConversation(id: string) {
  return useQuery({ queryKey: inboxKeys.detail(id), queryFn: () => apiGet<ConversationDetailDTO>(`/api/conversations/${id}`), refetchInterval: POLL_MS });
}

export function useMessages(id: string, limit: number) {
  return useQuery({
    queryKey: inboxKeys.messages(id, limit),
    queryFn: () => apiGet<MessagesPageDTO>(`/api/conversations/${id}/messages`, { limit }),
    refetchInterval: POLL_MS,
    placeholderData: keepPreviousData,
  });
}

/** Unread / needs-reply counts for the sidebar badge. Polls gently (30s, paused in background tabs). */
export function useInboxSummary(enabled = true) {
  return useQuery({
    queryKey: inboxKeys.summary,
    queryFn: () => apiGet<InboxSummaryDTO>("/api/conversations/summary"),
    refetchInterval: 30_000,
    retry: false,
    enabled,
  });
}

/** The badge number for the seller's Inbox (0 when signed in as an admin who isn't viewing a store). */
export function useInboxBadge(): number {
  const me = useMe();
  const summary = useInboxSummary(me.data?.user.role === "seller");
  return summary.data?.badge ?? 0;
}

function useRefreshInbox() {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: inboxKeys.all });
}

export type ReplyBody = { text: string } | { template: { name: string; language: string; params: string[] } };

export function useReply(id: string) {
  const refresh = useRefreshInbox();
  return useMutation({ mutationFn: (body: ReplyBody) => apiPost<MessageDTO>(`/api/conversations/${id}/messages`, body), onSettled: refresh });
}

export function useRetryMessage(id: string) {
  const refresh = useRefreshInbox();
  return useMutation({ mutationFn: (messageId: string) => apiPost<MessageDTO>(`/api/conversations/${id}/messages/${messageId}/retry`), onSettled: refresh });
}

export function useUpdateConversation(id: string) {
  const qc = useQueryClient();
  const refresh = useRefreshInbox();
  return useMutation({
    mutationFn: (body: { handoff?: boolean; status?: "open" | "closed" }) => apiPatch<ConversationDetailDTO>(`/api/conversations/${id}`, body),
    onSuccess: (data) => {
      qc.setQueryData(inboxKeys.detail(id), data);
      refresh();
    },
  });
}

export function useMarkRead(id: string) {
  const refresh = useRefreshInbox();
  return useMutation({ mutationFn: () => apiPost(`/api/conversations/${id}/read`), onSuccess: refresh });
}
