"use client";

import { AlertTriangle, ArrowLeft, Bot, Hand, ShoppingBag, User } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";

import { Button, ErrorState, Spinner, StatusBadge, useToast } from "@/components/ui";
import { handoffReasonLabel } from "@/lib/channels/dto";
import { cn } from "@/lib/cn";

import { ChannelIcon } from "../channels/bits";

import Composer from "./Composer";
import { contactName, contactSubline, dayLabel, initials, sameDay } from "./format";
import { useConversation, useMarkRead, useMessages, useRetryMessage, useUpdateConversation } from "./hooks";
import MessageBubble from "./MessageBubble";

export default function Thread({ id, onBack }: { id: string; onBack: () => void }) {
  const toast = useToast();
  const [limit, setLimit] = useState(100);
  const detailQuery = useConversation(id);
  const messagesQuery = useMessages(id, limit);
  const update = useUpdateConversation(id);
  const retry = useRetryMessage(id);
  const markRead = useMarkRead(id);
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  const detail = detailQuery.data;
  const messages = messagesQuery.data?.items;
  const unread = detail?.conversation.unreadCount ?? 0;
  const lastId = messages?.[messages.length - 1]?.id;

  // Opening a chat (or new messages arriving while it's open) marks it read.
  const { mutate: markReadMutate } = markRead;
  useEffect(() => {
    if (unread > 0) markReadMutate();
  }, [id, unread, markReadMutate]);

  // Keep the newest message in view unless the seller scrolled up to read history.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [lastId, id]);

  if (detailQuery.error && !detail) {
    return (
      <div className="flex h-full flex-col">
        <BackBar onBack={onBack} />
        <ErrorState onRetry={() => void detailQuery.refetch()} />
      </div>
    );
  }
  if (!detail) {
    return (
      <div className="flex h-full flex-col">
        <BackBar onBack={onBack} />
        <div className="flex flex-1 items-center justify-center">
          <Spinner />
        </div>
      </div>
    );
  }

  const c = detail.conversation;
  const name = contactName(c);
  const needsReply = c.handoff && c.status === "open";

  const toggleHandoff = () =>
    update.mutate(
      { handoff: !c.handoff },
      { onSuccess: () => toast.success(c.handoff ? "The AI agent will reply again" : "You're handling this chat. The AI agent is paused."), onError: (e) => toast.error(e.message) }
    );

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-2 py-2 sm:px-4">
        <button type="button" onClick={onBack} aria-label="Back to chats" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 lg:hidden">
          <ArrowLeft size={20} />
        </button>
        <span className="relative hidden shrink-0 sm:block">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-slate-600">{initials(name)}</span>
          <ChannelIcon type={c.channelType} size="sm" className="absolute -bottom-1 -right-1 ring-2 ring-white" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate text-[15px] font-bold text-slate-900">
            <ChannelIcon type={c.channelType} size="sm" className="sm:hidden" />
            <span className="truncate">{name}</span>
          </p>
          <p className="truncate text-xs text-slate-500">
            {contactSubline(c)}
            {detail.channel.isDemo && " · Demo"}
          </p>
        </div>
        <Button
          size="sm"
          variant={c.handoff ? "secondary" : "ghost"}
          icon={c.handoff ? <Bot size={15} aria-hidden /> : <Hand size={15} aria-hidden />}
          loading={update.isPending}
          onClick={toggleHandoff}
          className="h-10 shrink-0"
        >
          {c.handoff ? "Hand back to AI" : "Take over"}
        </Button>
      </div>

      {/* Context strip: customer, orders, state */}
      {(detail.customer || detail.orders.length > 0 || needsReply || c.status === "closed") && (
        <div className="flex gap-2 overflow-x-auto border-b border-slate-100 bg-slate-50/70 px-3 py-2 [scrollbar-width:none] sm:px-4">
          {needsReply && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
              <AlertTriangle size={12} aria-hidden /> {handoffReasonLabel(c.handoffReason) ?? "Needs your reply"}
            </span>
          )}
          {c.status === "closed" && <StatusBadge status="closed" />}
          {detail.customer && (
            <Link href={`/dashboard/customers/${detail.customer.id}`} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-200 hover:text-emerald-700">
              <User size={12} aria-hidden /> {detail.customer.name}
              {detail.customer.isBlocked && <span className="text-red-600"> · Blocked</span>}
            </Link>
          )}
          {detail.orders.map((o) => (
            <Link key={o.id} href={`/dashboard/orders/${o.id}`} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-200 hover:text-emerald-700">
              <ShoppingBag size={12} aria-hidden /> {o.orderNumber}
            </Link>
          ))}
        </div>
      )}

      {/* Messages */}
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-[#f6f8fb] px-3 py-4 sm:px-5"
        aria-live="polite"
      >
        {messagesQuery.data?.nextBefore && (
          <div className="text-center">
            <Button size="sm" variant="ghost" onClick={() => setLimit(200)} disabled={limit >= 200}>
              {limit >= 200 ? "Showing the latest 200 messages" : "Show earlier messages"}
            </Button>
          </div>
        )}
        {!messages ? (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        ) : messages.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">No messages yet.</p>
        ) : (
          messages.map((m, i) => (
            <Fragment key={m.id}>
              {(i === 0 || !sameDay(messages[i - 1].createdAt, m.createdAt)) && (
                <p className="py-2 text-center">
                  <span className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-slate-500 shadow-sm ring-1 ring-slate-200">{dayLabel(m.createdAt)}</span>
                </p>
              )}
              <MessageBubble
                m={m}
                retrying={retry.isPending && retry.variables === m.id}
                onRetry={() =>
                  retry.mutate(m.id, {
                    onSuccess: (r) => (r.status === "sent" ? toast.success("Sent") : toast.error("Still not sent", r.error?.message)),
                    onError: (e) => toast.error(e.message),
                  })
                }
              />
            </Fragment>
          ))
        )}
      </div>

      <div className={cn(!detail.sendBlockedReason && "shrink-0")}>
        <Composer
          detail={detail}
          onSent={() => {
            stickToBottom.current = true;
          }}
        />
      </div>
    </div>
  );
}

function BackBar({ onBack }: { onBack: () => void }) {
  return (
    <div className="border-b border-slate-200 px-2 py-2 lg:hidden">
      <button type="button" onClick={onBack} aria-label="Back to chats" className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100">
        <ArrowLeft size={20} />
      </button>
    </div>
  );
}
