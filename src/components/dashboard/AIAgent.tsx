"use client";

import { ArrowUpRight, Bot, CheckCircle2, Clock, Inbox, MessageCircle, Power, Send, Settings2, ShoppingBag, Sparkles, UserRound, Zap } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import AssistantChat, { useAssistantChat } from "@/components/agent/AssistantChat";
import { useAgentStats, useSaveAgentSettings, type AgentStats } from "@/components/agent/hooks";
import { Skeleton, useToast } from "@/components/ui";
import { CHANNEL_LABELS } from "@/constants/channels";
import { cn } from "@/lib/cn";
import { formatRs } from "@/services/orders/format";

const ACTIVITY_STYLE = {
  reply: { icon: MessageCircle, color: "text-emerald-600 bg-emerald-50" },
  order: { icon: ShoppingBag, color: "text-blue-600 bg-blue-50" },
  handoff: { icon: UserRound, color: "text-amber-700 bg-amber-50" },
} as const;

function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

function Activity({ items }: { items: AgentStats["activity"] }) {
  if (!items.length) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center">
        <p className="text-sm font-semibold text-slate-700">No AI activity yet</p>
        <p className="mt-1 text-xs text-slate-500">Replies and orders from your agent will show up here.</p>
        <Link href="/dashboard/ai-agent?tab=test" className="mt-2 inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800">
          Try your agent <ArrowUpRight size={13} aria-hidden />
        </Link>
      </div>
    );
  }
  return (
    <ul className="space-y-3">
      {items.map((a) => {
        const { icon: Icon, color } = ACTIVITY_STYLE[a.kind];
        const body = (
          <>
            <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", color)}>
              <Icon size={17} aria-hidden />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-800">{a.title}</p>
              {a.detail && <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{a.detail}</p>}
              <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                <Clock size={11} aria-hidden />
                {timeAgo(a.at)}
              </p>
            </div>
          </>
        );
        return (
          <li key={a.id}>
            {a.link ? (
              <Link href={a.link} className="-mx-1.5 flex gap-3 rounded-lg px-1.5 py-1 transition hover:bg-slate-50">
                {body}
              </Link>
            ) : (
              <div className="flex gap-3">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default function AIAgent() {
  const toast = useToast();
  const { data, isLoading, isError, refetch } = useAgentStats();
  const save = useSaveAgentSettings();
  const chat = useAssistantChat();
  const [chatOpen, setChatOpen] = useState(false);
  const [message, setMessage] = useState("");

  const enabled = save.isPending && save.variables?.enabled !== undefined ? Boolean(save.variables.enabled) : (data?.enabled ?? true);

  const live = data?.liveChannels ?? [];

  const toggle = () =>
    save.mutate(
      { enabled: !enabled },
      { onSuccess: () => toast.success(!enabled ? "AI agent is on" : "AI agent is paused"), onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save") }
    );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const q = message.trim();
    if (!q) return;
    setMessage("");
    chat.send(q);
    setChatOpen(true);
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-labelledby="ai-agent-title">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-lg shadow-emerald-200">
            <Bot size={23} aria-hidden />
          </div>
          <div className="min-w-0">
            <h2 id="ai-agent-title" className="truncate font-bold text-slate-900">
              {data?.agentName ?? "Karobar AI Agent"}
            </h2>
            <p className="text-xs text-slate-500">Your AI sales assistant</p>
          </div>
        </div>
        <Link href="/dashboard/ai-agent" className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700" aria-label="AI agent settings" title="Settings">
          <Settings2 size={20} />
        </Link>
      </div>

      <div className="space-y-5 p-5">
        {/* Agent status */}
        <div className={cn("rounded-xl p-4 text-white", enabled ? "bg-gradient-to-br from-emerald-600 via-emerald-600 to-teal-700" : "bg-gradient-to-br from-slate-600 to-slate-800")}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="mb-2 flex items-center gap-2">
                <span className="relative flex h-2.5 w-2.5">
                  {enabled && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-200 opacity-75" />}
                  <span className={cn("relative inline-flex h-2.5 w-2.5 rounded-full", enabled ? "bg-white" : "bg-slate-300")} />
                </span>
                <span className="text-xs font-semibold text-emerald-50">{!enabled ? "AGENT IS PAUSED" : live.length ? "AGENT IS ACTIVE" : "NO CHANNEL YET"}</span>
              </div>
              <h3 className="text-lg font-bold">{enabled ? (live.length ? "Your AI is working!" : "Your AI is ready") : "Your AI is paused"}</h3>
              <p className="mt-1 max-w-[240px] text-xs leading-5 text-emerald-50">
                {!enabled ? (
                  "New chats go straight to your inbox."
                ) : live.length ? (
                  `Answering customers on ${live.map((c) => CHANNEL_LABELS[c]).join(" and ")}, day and night.`
                ) : (
                  <>
                    Connect WhatsApp or Instagram so it can start answering customers.{" "}
                    <Link href="/dashboard/channels" className="font-semibold text-white underline underline-offset-2">
                      Connect
                    </Link>
                  </>
                )}
              </p>
            </div>
            <div className="rounded-xl bg-white/15 p-3">
              <Sparkles size={26} aria-hidden />
            </div>
          </div>
          {data && !data.ai.configured && <p className="mt-3 rounded-lg bg-white/15 px-2.5 py-1.5 text-[11px] leading-4 text-emerald-50">Demo replies for now — full AI replies come on soon.</p>}
          <div className="mt-4 flex items-center justify-between border-t border-white/20 pt-3">
            <span className="text-sm font-medium">AI Agent Control</span>
            <button
              type="button"
              onClick={toggle}
              disabled={isLoading || save.isPending}
              role="switch"
              aria-checked={enabled}
              aria-label={enabled ? "Pause AI agent" : "Turn on AI agent"}
              className={cn("flex min-h-9 items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold transition disabled:opacity-70", enabled ? "bg-white text-emerald-700" : "bg-slate-900 text-white")}
            >
              <Power size={13} aria-hidden />
              {enabled ? "ON" : "OFF"}
            </button>
          </div>
        </div>

        {/* Performance */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Today&apos;s performance</h3>
            {data && <span className="text-xs text-slate-400">7 days: {data.last7Days.messagesHandled} msgs · {data.last7Days.ordersBooked} orders</span>}
          </div>
          {isError ? (
            <button type="button" onClick={() => void refetch()} className="w-full rounded-xl border border-red-100 bg-red-50 px-3 py-3 text-sm text-red-700">
              Couldn&apos;t load AI stats. Tap to retry.
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600">
                  <MessageCircle size={16} aria-hidden />
                </div>
                {data ? <p className="text-xl font-bold text-slate-900">{data.today.messagesHandled.toLocaleString("en-US")}</p> : <Skeleton className="h-7 w-12" />}
                <p className="text-xs text-slate-500">Messages handled</p>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-600">
                  <CheckCircle2 size={16} aria-hidden />
                </div>
                {data ? <p className="text-xl font-bold text-slate-900">{data.today.ordersBooked}</p> : <Skeleton className="h-7 w-10" />}
                <p className="text-xs text-slate-500">Orders booked by AI{data && data.today.ordersValue > 0 ? ` · ${formatRs(data.today.ordersValue)}` : ""}</p>
              </div>
            </div>
          )}
          {data && data.needsReply > 0 && (
            <Link href="/dashboard/inbox" className="mt-3 flex min-h-11 items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 text-sm font-semibold text-amber-900 transition hover:bg-amber-100">
              <span className="flex items-center gap-2">
                <Inbox size={16} aria-hidden />
                {data.needsReply} chat{data.needsReply === 1 ? " needs" : "s need"} your reply
              </span>
              <ArrowUpRight size={15} aria-hidden />
            </Link>
          )}
        </div>

        {/* Recent activity */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Recent activity</h3>
            <Link href="/dashboard/ai-agent" className="flex min-h-9 items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700">
              Agent settings <ArrowUpRight size={13} aria-hidden />
            </Link>
          </div>
          {data ? (
            <Activity items={data.activity} />
          ) : isError ? null : (
            <div className="space-y-3">
              {[0, 1].map((i) => (
                <div key={i} className="flex gap-3">
                  <Skeleton className="h-9 w-9 rounded-lg" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3.5 w-2/3" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Ask AI */}
        <form onSubmit={submit} className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <Zap size={15} className="text-emerald-600" aria-hidden />
              <span className="text-xs font-bold text-emerald-800">Ask your AI assistant</span>
            </span>
            {chat.turns.length > 0 && (
              <button type="button" onClick={() => setChatOpen(true)} className="min-h-8 text-xs font-semibold text-emerald-700 hover:text-emerald-800">
                Open chat
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-1.5">
            <label htmlFor="ask-store" className="sr-only">
              Ask anything about your store
            </label>
            <input
              id="ask-store"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Ask anything about your store..."
              maxLength={500}
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-[15px] text-slate-700 outline-none placeholder:text-slate-400 sm:text-sm"
            />
            <button
              type="submit"
              disabled={!message.trim()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Ask"
            >
              <Send size={15} />
            </button>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">E.g. “Aaj kitni sale hui?”, “Which products are low on stock?”</p>
        </form>
      </div>

      <AssistantChat open={chatOpen} onClose={() => setChatOpen(false)} chat={chat} />
    </section>
  );
}
