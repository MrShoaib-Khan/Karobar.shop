"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiGet, apiPatch } from "@/lib/fetcher";
import type { AiStatus } from "@/lib/ai/provider";
import type { AgentSettingsDTO } from "@/services/agent/settings";
import type { AgentStats } from "@/services/agent/stats";
import type { AgentSettingsUpdateInput } from "@/validators/agent";

export type { AgentSettingsDTO, AgentStats, AiStatus };

export interface AgentSettingsResponse {
  settings: AgentSettingsDTO;
  ai: AiStatus;
}

export const AGENT_SETTINGS_KEY = ["agent", "settings"] as const;
export const AGENT_STATS_KEY = ["agent", "stats"] as const;

export function useAgentSettings() {
  return useQuery({ queryKey: AGENT_SETTINGS_KEY, queryFn: () => apiGet<AgentSettingsResponse>("/api/agent/settings") });
}

/** PATCH /api/agent/settings; the response replaces the cached settings and refreshes the widget. */
export function useSaveAgentSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: AgentSettingsUpdateInput) => apiPatch<AgentSettingsResponse>("/api/agent/settings", body),
    onSuccess: (data) => {
      queryClient.setQueryData(AGENT_SETTINGS_KEY, data);
      void queryClient.invalidateQueries({ queryKey: AGENT_STATS_KEY });
      void queryClient.invalidateQueries({ queryKey: ["inbox"] }); // the inbox shows whether the AI is on
    },
  });
}

export function useAgentStats() {
  return useQuery({ queryKey: AGENT_STATS_KEY, queryFn: () => apiGet<AgentStats>("/api/agent/stats"), refetchInterval: 60_000 });
}
