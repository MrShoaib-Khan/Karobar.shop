"use client";

import { Check, Copy } from "lucide-react";
import { useState, type ReactNode } from "react";
import { FaInstagram, FaWhatsapp } from "react-icons/fa6";

import { Badge, StatusBadge } from "@/components/ui";
import type { ChannelType } from "@/constants/channels";
import type { ChannelDTO } from "@/lib/channels/dto";
import { cn } from "@/lib/cn";

/** Round brand mark for a channel. */
export function ChannelIcon({ type, size = "md", className }: { type: ChannelType; size?: "sm" | "md" | "lg"; className?: string }) {
  const box = size === "sm" ? "h-5 w-5" : size === "lg" ? "h-12 w-12" : "h-10 w-10";
  const icon = size === "sm" ? 11 : size === "lg" ? 26 : 21;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full text-white",
        type === "whatsapp" ? "bg-[#25D366]" : "bg-gradient-to-br from-[#f58529] via-[#dd2a7b] to-[#8134af]",
        box,
        className
      )}
      aria-hidden
    >
      {type === "whatsapp" ? <FaWhatsapp size={icon} /> : <FaInstagram size={icon} />}
    </span>
  );
}

export function ChannelStatus({ channel }: { channel: Pick<ChannelDTO, "status" | "isDemo"> }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <StatusBadge status={channel.status} label={channel.status === "connected" ? "Connected" : channel.status === "error" ? "Error" : "Disconnected"} />
      {channel.status !== "disconnected" && channel.isDemo && <Badge tone="violet">Demo mode</Badge>}
    </span>
  );
}

/** Accessible on/off switch (44px touch target). */
export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className={cn("flex min-h-11 cursor-pointer items-center justify-between gap-4", disabled && "cursor-not-allowed opacity-60")}>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-900">{label}</span>
        {description && <span className="mt-0.5 block text-xs text-slate-500">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500",
          checked ? "bg-emerald-500" : "bg-slate-300"
        )}
      >
        <span className={cn("inline-block h-5 w-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-6" : "translate-x-1")} />
      </button>
    </label>
  );
}

/** Read-only value with a copy button. */
export function CopyField({ label, value, secret }: { label: string; value: string; secret?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [shown, setShown] = useState(!secret);
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-semibold text-slate-800">{label}</p>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-[13px] text-slate-700">
          {shown ? value : "•".repeat(Math.min(24, value.length))}
        </code>
        {secret && (
          <button type="button" onClick={() => setShown((v) => !v)} className="h-11 shrink-0 rounded-xl px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100">
            {shown ? "Hide" : "Show"}
          </button>
        )}
        <button
          type="button"
          aria-label={`Copy ${label}`}
          onClick={() => {
            void navigator.clipboard?.writeText(value).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:text-emerald-700"
        >
          {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        </button>
      </div>
    </div>
  );
}

export const CHANNEL_COPY: Record<ChannelType, { name: string; tagline: string; handleLabel: string }> = {
  whatsapp: { name: "WhatsApp", tagline: "Your WhatsApp Business number", handleLabel: "Number" },
  instagram: { name: "Instagram", tagline: "Direct messages on your Instagram business account", handleLabel: "Account" },
};
