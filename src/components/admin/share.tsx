"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { FaWhatsapp } from "react-icons/fa";

import { Button, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";

export function CopyButton({ text, label = "Copy link", className, size = "md" }: { text: string; label?: string; className?: string; size?: "sm" | "md" }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="secondary"
      size={size}
      className={className}
      icon={done ? <Check size={16} aria-hidden className="text-emerald-600" /> : <Copy size={16} aria-hidden />}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          window.setTimeout(() => setDone(false), 2000);
        } catch {
          toast.error("Couldn't copy", "Long-press the link to copy it.");
        }
      }}
    >
      {done ? "Copied" : label}
    </Button>
  );
}

export function WhatsAppButton({ href, className, size = "md", label = "Share on WhatsApp" }: { href: string; className?: string; size?: "sm" | "md"; label?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#25D366] font-semibold text-white shadow-sm transition hover:brightness-95",
        size === "sm" ? "h-9 px-3 text-xs" : "h-11 px-4 text-sm",
        className
      )}
    >
      <FaWhatsapp size={size === "sm" ? 15 : 18} aria-hidden />
      {label}
    </a>
  );
}
