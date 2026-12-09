"use client";

import { AlertCircle, Bot, Check, CheckCheck, Clock, FileText, Image as ImageIcon, MapPin, Mic, RotateCw, Sticker, Video } from "lucide-react";

import type { MessageDTO } from "@/lib/channels/dto";
import { cn } from "@/lib/cn";

import { clockTime } from "./format";

function Ticks({ status }: { status: MessageDTO["status"] }) {
  if (status === "queued") return <Clock size={13} aria-label="Sending" />;
  if (status === "sent") return <Check size={14} aria-label="Sent" />;
  if (status === "delivered") return <CheckCheck size={14} aria-label="Delivered" />;
  if (status === "read") return <CheckCheck size={14} className="text-sky-500" aria-label="Read" />;
  return null;
}

const MEDIA: Record<string, { icon: typeof ImageIcon; label: string }> = {
  image: { icon: ImageIcon, label: "Photo" },
  audio: { icon: Mic, label: "Voice message" },
  video: { icon: Video, label: "Video" },
  document: { icon: FileText, label: "Document" },
  sticker: { icon: Sticker, label: "Sticker" },
};

function Body({ m }: { m: MessageDTO }) {
  if (m.type === "template") {
    return (
      <span className="block">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
          <FileText size={13} aria-hidden /> Template: {m.template?.name}
        </span>
        {m.template?.params.length ? <span className="mt-1 block">{m.template.params.join(" · ")}</span> : null}
      </span>
    );
  }
  if (m.type === "location" && m.location) {
    const label = m.location.label || m.location.address || "Location";
    return (
      <a href={`https://maps.google.com/?q=${m.location.lat},${m.location.lng}`} target="_blank" rel="noreferrer" className="flex items-start gap-1.5 font-medium text-emerald-700 hover:underline">
        <MapPin size={16} className="mt-0.5 shrink-0" aria-hidden />
        <span>
          {label}
          {m.location.address && m.location.label && <span className="block text-xs font-normal text-slate-500">{m.location.address}</span>}
        </span>
      </a>
    );
  }
  const media = MEDIA[m.type];
  if (media) {
    const Icon = media.icon;
    return (
      <span className="block">
        <span className="flex items-center gap-1.5 font-medium text-slate-600">
          <Icon size={16} aria-hidden /> {media.label}
          {m.media?.url && (
            <a href={m.media.url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-emerald-700 hover:underline">
              Open
            </a>
          )}
        </span>
        {m.text && <span className="mt-1 block whitespace-pre-wrap break-words">{m.text}</span>}
      </span>
    );
  }
  if (m.type === "unsupported") return <span className="italic text-slate-500">{m.text || "The customer sent something we can't show here"}</span>;
  return <span className="whitespace-pre-wrap break-words">{m.text}</span>;
}

export default function MessageBubble({ m, onRetry, retrying }: { m: MessageDTO; onRetry: () => void; retrying: boolean }) {
  const inbound = m.direction === "inbound";
  const agent = m.sender === "agent";
  return (
    <div className={cn("flex", inbound ? "justify-start" : "justify-end")}>
      <div className="max-w-[85%] sm:max-w-[70%]">
        {!inbound && (
          <p className={cn("mb-0.5 flex items-center justify-end gap-1 text-[11px] font-semibold", agent ? "text-violet-600" : "text-emerald-700")}>
            {agent ? (
              <>
                <Bot size={12} aria-hidden /> AI agent
              </>
            ) : m.sender === "system" ? (
              "Karobar"
            ) : (
              "You"
            )}
          </p>
        )}
        <div
          className={cn(
            "rounded-2xl px-3.5 py-2 text-[14px] leading-relaxed text-slate-800 shadow-sm ring-1 ring-inset",
            inbound ? "rounded-bl-md bg-white ring-slate-200" : agent ? "rounded-br-md bg-violet-50 ring-violet-100" : "rounded-br-md bg-emerald-50 ring-emerald-100",
            m.status === "failed" && "ring-red-200"
          )}
        >
          <Body m={m} />
          <span className="mt-1 flex items-center justify-end gap-1 text-[11px] text-slate-400">
            {clockTime(m.createdAt)}
            {!inbound && <Ticks status={m.status} />}
          </span>
        </div>
        {m.status === "failed" && !inbound && (
          <div className="mt-1 flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-xs text-red-600">
            <span className="flex min-w-0 items-center gap-1">
              <AlertCircle size={13} className="shrink-0" aria-hidden />
              <span className="break-words">
                Not sent{m.error?.message ? `: ${m.error.message.replace(/\.$/, "")}` : ""}.{m.nextRetryAt ? " Retrying automatically." : ""}
              </span>
            </span>
            <button type="button" onClick={onRetry} disabled={retrying} className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60">
              <RotateCw size={13} className={cn(retrying && "animate-spin")} aria-hidden /> Retry
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
