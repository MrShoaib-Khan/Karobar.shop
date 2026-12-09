"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { ChannelType } from "@/constants/channels";
import type { ChannelDTO, ChannelsOverviewDTO, MessageDTO } from "@/lib/channels/dto";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/fetcher";

export const channelKeys = { all: ["channels"] as const };

export function useChannels() {
  return useQuery({ queryKey: channelKeys.all, queryFn: () => apiGet<ChannelsOverviewDTO>("/api/channels") });
}

function useRefresh() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: channelKeys.all });
    void qc.invalidateQueries({ queryKey: ["inbox"] });
  };
}

type TestResult = { channel: ChannelDTO; test: { ok: boolean; message: string } };

export type ConnectBody = { mode: "demo" } | { mode: "meta"; accountId: string; businessAccountId?: string; accessToken: string };

export function useConnectChannel(type: ChannelType) {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (body: ConnectBody) => apiPost<TestResult>(`/api/channels/${type}/connect`, body), onSuccess: refresh });
}

export function useTestChannel(type: ChannelType) {
  const refresh = useRefresh();
  return useMutation({ mutationFn: () => apiPost<TestResult>(`/api/channels/${type}/test`), onSuccess: refresh });
}

export function useSetAgent(type: ChannelType) {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (agentEnabled: boolean) => apiPatch<ChannelDTO>(`/api/channels/${type}`, { agentEnabled }), onSuccess: refresh });
}

export function useDisconnectChannel(type: ChannelType) {
  const refresh = useRefresh();
  return useMutation({ mutationFn: () => apiDelete<{ channel: ChannelDTO; handedOff: number }>(`/api/channels/${type}`), onSuccess: refresh });
}

export function useSendTestMessage(type: ChannelType) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (to: string) => apiPost<{ message: MessageDTO; conversationId: string }>(`/api/channels/${type}/test-message`, { to }),
    onSuccess: refresh,
  });
}

export interface SimulateBody {
  from: string;
  name?: string;
  kind: "text" | "location" | "image" | "voice";
  text?: string;
}

export function useSimulate() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ type, ...body }: SimulateBody & { type: ChannelType }) =>
      apiPost<{ outcome: string; conversationId: string | null; agentCalled: boolean; replies: number }>(`/api/channels/${type}/simulate`, body),
    onSuccess: refresh,
  });
}
