"use client";

import { Clock, SendHorizontal, Unplug } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { Button, Select, useToast } from "@/components/ui";
import type { ConversationDetailDTO } from "@/lib/channels/dto";

import { useReply } from "./hooks";

/** Templates must be approved in the seller's WhatsApp Manager; only Meta's sample is listed until template sync exists. */
const TEMPLATES = [{ value: "hello_world", label: "Hello (WhatsApp’s standard greeting)", language: "en_US" }];

export default function Composer({ detail, onSent }: { detail: ConversationDetailDTO; onSent: () => void }) {
  const toast = useToast();
  const reply = useReply(detail.conversation.id);
  const [text, setText] = useState("");
  const [template, setTemplate] = useState(TEMPLATES[0].value);
  const ref = useRef<HTMLTextAreaElement>(null);
  const { conversation } = detail;

  if (detail.sendBlockedReason) {
    return (
      <div className="flex items-start gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
        <Unplug size={16} className="mt-0.5 shrink-0" aria-hidden />
        <p>
          {detail.sendBlockedReason}{" "}
          <Link href={`/dashboard/channels/${conversation.channelType}`} className="font-semibold text-emerald-700 hover:underline">
            Open settings
          </Link>
        </p>
      </div>
    );
  }

  const done = (sent: { status: string; error: { message: string } | null }) => {
    if (sent.status === "failed") toast.error("Couldn't send", sent.error?.message ?? "We'll retry automatically.");
    onSent();
  };

  if (!detail.canReplyFreely) {
    const chosen = TEMPLATES.find((t) => t.value === template) ?? TEMPLATES[0];
    return (
      <div className="space-y-2 border-t border-slate-200 bg-white px-3 py-3 sm:px-4">
        <p className="flex items-start gap-1.5 text-xs text-amber-800">
          <Clock size={14} className="mt-px shrink-0" aria-hidden />
          More than 24 hours since the customer’s last message. WhatsApp only allows an approved template until they reply.
        </p>
        <div className="flex gap-2">
          <Select aria-label="Template" value={template} onChange={(e) => setTemplate(e.target.value)} options={TEMPLATES} className="min-w-0 flex-1" />
          <Button
            loading={reply.isPending}
            onClick={() =>
              reply.mutate({ template: { name: chosen.value, language: chosen.language, params: [] } }, { onSuccess: done, onError: (e) => toast.error(e.message) })
            }
          >
            Send
          </Button>
        </div>
      </div>
    );
  }

  const send = (e?: FormEvent) => {
    e?.preventDefault();
    const value = text.trim();
    if (!value || reply.isPending) return;
    reply.mutate(
      { text: value },
      {
        onSuccess: (m) => {
          setText("");
          if (ref.current) ref.current.style.height = "";
          done(m);
        },
        onError: (err) => toast.error(err.message),
      }
    );
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends on computers; on phones Enter adds a new line and the button sends.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
      e.preventDefault();
      send();
    }
  };

  return (
    <form onSubmit={send} className="border-t border-slate-200 bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 sm:px-4">
      {!conversation.handoff && detail.channel.agentEnabled && <p className="mb-1.5 text-[11px] text-slate-500">Sending a reply pauses the AI agent for this chat.</p>}
      <div className="flex items-end gap-2">
        <label htmlFor="reply-text" className="sr-only">
          Your reply
        </label>
        <textarea
          id="reply-text"
          ref={ref}
          rows={1}
          value={text}
          maxLength={4000}
          onChange={(e) => {
            setText(e.target.value);
            e.target.style.height = "auto";
            e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
          }}
          onKeyDown={onKeyDown}
          placeholder="Type a reply…"
          className="max-h-40 min-h-11 flex-1 resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[15px] text-slate-900 shadow-sm outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10 sm:text-sm"
        />
        <Button type="submit" size="icon" aria-label="Send" loading={reply.isPending} disabled={!text.trim()}>
          {!reply.isPending && <SendHorizontal size={18} aria-hidden />}
        </Button>
      </div>
    </form>
  );
}
