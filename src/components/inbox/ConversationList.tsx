"use client";

import { Hand, Inbox, MessageSquarePlus } from "lucide-react";

import { Button, ButtonLink, EmptyState, ErrorState, SearchInput, Select, SkeletonList, Tabs } from "@/components/ui";
import { handoffReasonLabel, type ConversationListItemDTO } from "@/lib/channels/dto";
import { cn } from "@/lib/cn";

import { ChannelIcon } from "../channels/bits";

import { contactName, initials, shortTime } from "./format";
import { useConversations } from "./hooks";

export type InboxFilter = "all" | "attention" | "unread";

function ConversationRow({ c, active, onSelect }: { c: ConversationListItemDTO; active: boolean; onSelect: () => void }) {
  const name = contactName(c);
  const needsReply = c.needsReply;
  const paused = c.handoff && c.status === "open" && !needsReply;
  const reason = handoffReasonLabel(c.handoffReason);
  const unread = c.unreadCount > 0;
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? "true" : undefined}
        className={cn(
          "flex w-full items-start gap-3 px-4 py-3 text-left transition",
          active ? "bg-emerald-50/80" : "hover:bg-slate-50",
          "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500"
        )}
      >
        <span className="relative shrink-0">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-slate-600">{initials(name)}</span>
          <ChannelIcon type={c.channelType} size="sm" className="absolute -bottom-1 -right-1 ring-2 ring-white" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={cn("truncate text-sm", unread ? "font-bold text-slate-900" : "font-semibold text-slate-800")}>{name}</span>
            <span className={cn("shrink-0 text-[11px]", unread ? "font-semibold text-emerald-700" : "text-slate-400")}>{shortTime(c.lastMessageAt)}</span>
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-2">
            <span className={cn("truncate text-[13px]", unread ? "text-slate-700" : "text-slate-500")}>{c.lastMessagePreview || "No messages yet"}</span>
            {unread && <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 px-1.5 text-[11px] font-bold text-white">{c.unreadCount}</span>}
          </span>
          {needsReply ? (
            <span className="mt-1 flex min-w-0 items-center gap-1.5 text-[11px]">
              <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">Needs reply</span>
              {reason && <span className="truncate text-amber-800/80">{reason}</span>}
            </span>
          ) : paused ? (
            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
              <Hand size={11} aria-hidden /> You&apos;re handling · AI paused
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

export default function ConversationList({
  selectedId,
  filter,
  channel,
  search,
  onFilter,
  onSelect,
  onSimulate,
}: {
  selectedId: string | null;
  filter: InboxFilter;
  channel: string;
  search: string;
  onFilter: (patch: { filter?: string; channel?: string; search?: string }) => void;
  onSelect: (id: string) => void;
  onSimulate?: () => void;
}) {
  const query = useConversations({ filter: filter === "all" ? undefined : filter, channel: channel || undefined, search: search || undefined, limit: 50 });
  const data = query.data;
  const filtered = filter !== "all" || Boolean(channel) || Boolean(search);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-3 border-b border-slate-100 px-4 pt-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">Inbox</h1>
          {onSimulate && (
            <Button size="sm" variant="secondary" icon={<MessageSquarePlus size={15} aria-hidden />} onClick={onSimulate}>
              Play the customer
            </Button>
          )}
        </div>
        <div className="flex gap-2">
          <SearchInput defaultValue={search} onSearch={(v) => onFilter({ search: v })} placeholder="Search chats" className="flex-1" ariaLabel="Search chats" />
          <Select
            aria-label="Channel"
            value={channel}
            onChange={(e) => onFilter({ channel: e.target.value })}
            className="w-[7.5rem]"
            options={[
              { value: "", label: "All" },
              { value: "whatsapp", label: "WhatsApp" },
              { value: "instagram", label: "Instagram" },
            ]}
          />
        </div>
        <Tabs<InboxFilter>
          ariaLabel="Show"
          value={filter}
          onChange={(v) => onFilter({ filter: v === "all" ? "" : v })}
          items={[
            { value: "all", label: "All" },
            { value: "attention", label: "Needs reply", count: data?.counts.attention || undefined },
            { value: "unread", label: "Unread", count: data?.counts.unread || undefined },
          ]}
          className="border-b-0"
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {query.error && !data ? (
          <ErrorState onRetry={() => void query.refetch()} />
        ) : !data ? (
          <SkeletonList rows={6} />
        ) : data.items.length === 0 ? (
          filtered ? (
            <EmptyState icon={Inbox} title="No chats match" description="Try another search or filter." action={<Button variant="secondary" onClick={() => onFilter({ filter: "", channel: "", search: "" })}>Show all chats</Button>} />
          ) : (
            <EmptyState
              icon={Inbox}
              title="No chats yet"
              description="Messages from WhatsApp and Instagram customers appear here."
              action={onSimulate ? <Button onClick={onSimulate}>Play the customer</Button> : <ButtonLink href="/dashboard/channels">Connect a channel</ButtonLink>}
            />
          )
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.items.map((c) => (
              <ConversationRow key={c.id} c={c} active={c.id === selectedId} onSelect={() => onSelect(c.id)} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
