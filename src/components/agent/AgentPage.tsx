"use client";

import { Bot, CheckCircle2, KeyRound } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { Card, ErrorState, PageHeader, SkeletonText, Switch, Tabs, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";

import AgentChannels from "./AgentChannels";
import AgentSettingsForm from "./AgentSettingsForm";
import { useAgentSettings, useSaveAgentSettings, type AgentSettingsDTO, type AiStatus } from "./hooks";
import Playground from "./Playground";

const PROVIDER_LABELS: Record<string, string> = { openai: "OpenAI", google: "Google Gemini", mock: "Demo" };

/** Kept for the agent screens' imports: the kit's switch. */
export function AgentSwitch(props: { checked: boolean; onChange: (next: boolean) => void; disabled?: boolean; label: string }) {
  return <Switch {...props} />;
}

function StatusCard({ settings, ai }: { settings: AgentSettingsDTO; ai: AiStatus }) {
  const toast = useToast();
  const save = useSaveAgentSettings();
  const enabled = save.isPending && save.variables?.enabled !== undefined ? Boolean(save.variables.enabled) : settings.enabled;

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-4 sm:px-5">
        <div className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white", enabled ? "bg-gradient-to-br from-emerald-500 to-teal-700" : "bg-slate-400")}>
          <Bot size={22} aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-slate-900">
            {settings.agentName} is {enabled ? "on" : "off"}
          </p>
          <p className="text-sm text-slate-500">{enabled ? "Replying to customers on the channels below." : "Off everywhere. Every customer message waits for you in the Inbox."}</p>
        </div>
        <AgentSwitch
          checked={enabled}
          disabled={save.isPending}
          label={enabled ? "Turn the AI agent off" : "Turn the AI agent on"}
          onChange={(next) =>
            save.mutate({ enabled: next }, { onSuccess: () => toast.success(next ? "AI agent is on" : "AI agent is off"), onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save") })
          }
        />
      </div>
      <div className={cn("flex items-start gap-2.5 border-t px-4 py-3 text-sm sm:px-5", ai.configured ? "border-slate-100 bg-slate-50/70 text-slate-600" : "border-amber-100 bg-amber-50 text-amber-900")}>
        {ai.configured ? <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden /> : <KeyRound size={17} className="mt-0.5 shrink-0 text-amber-600" aria-hidden />}
        {ai.configured ? (
          <p>
            AI connected: <span className="font-semibold">{PROVIDER_LABELS[ai.provider] ?? ai.provider}</span> · {ai.model}
          </p>
        ) : (
          <p>
            <span className="font-semibold">Demo replies for now.</span> The assistant answers from your real products, prices and orders, but with simple ready-made sentences. Full AI replies switch on once Karobar turns them on for your shop.
          </p>
        )}
      </div>
    </Card>
  );
}

const TABS = [
  { value: "settings", label: "Settings" },
  { value: "test", label: "Test chat" },
] as const;
type Tab = (typeof TABS)[number]["value"];

export default function AgentPage() {
  const { data, isLoading, error, refetch } = useAgentSettings();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab: Tab = searchParams.get("tab") === "test" ? "test" : "settings";
  const setTab = (value: Tab) => router.replace(value === "test" ? `${pathname}?tab=test` : pathname, { scroll: false });

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader title="AI Agent" description="Your 24/7 sales assistant: answers customers in Urdu, Roman Urdu or English and books orders." />
      <Tabs<Tab> ariaLabel="AI agent sections" items={TABS.map((t) => ({ value: t.value, label: t.label }))} value={tab} onChange={setTab} bleed={false} className="mb-4 lg:hidden" />
      {isLoading ? (
        <Card className="p-5">
          <SkeletonText lines={8} />
        </Card>
      ) : error || !data ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_440px]">
          <div className={cn("min-w-0 space-y-4", tab === "test" && "hidden lg:block")}>
            <StatusCard settings={data.settings} ai={data.ai} />
            <AgentChannels masterOn={data.settings.enabled} />
            <AgentSettingsForm settings={data.settings} />
          </div>
          <div className={cn("min-w-0 lg:sticky lg:top-4", tab === "settings" && "hidden lg:block")}>
            <Playground agentEnabled={data.settings.enabled} />
          </div>
        </div>
      )}
    </div>
  );
}
