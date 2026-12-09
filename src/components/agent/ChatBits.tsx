"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { cn } from "@/lib/cn";

/** One chat bubble. `side="right"` is the person typing (customer in the playground, seller in the assistant). */
export function Bubble({ side, children, footer, tone = "default" }: { side: "left" | "right"; children: ReactNode; footer?: ReactNode; tone?: "default" | "muted" }) {
  return (
    <div className={cn("flex w-full", side === "right" ? "justify-end" : "justify-start")}>
      <div className={cn("max-w-[85%] sm:max-w-[80%]", side === "right" ? "items-end" : "items-start", "flex flex-col gap-1")}>
        <div
          className={cn(
            "whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-[15px] leading-relaxed shadow-sm sm:text-sm",
            side === "right" ? "rounded-br-md bg-emerald-600 text-white" : "rounded-bl-md border border-slate-200/80 bg-white text-slate-800",
            tone === "muted" && "italic opacity-90"
          )}
          dir="auto"
        >
          {children}
        </div>
        {footer && <div className={cn("px-1 text-[11px] text-slate-500", side === "right" && "text-right")}>{footer}</div>}
      </div>
    </div>
  );
}

/** Centered note in the transcript (handoff, agent off…). */
export function SystemNote({ children, tone = "amber" }: { children: ReactNode; tone?: "amber" | "slate" }) {
  return (
    <div className="flex justify-center">
      <p className={cn("rounded-full px-3 py-1 text-center text-xs font-medium", tone === "amber" ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200" : "bg-slate-100 text-slate-600")}>{children}</p>
    </div>
  );
}

export function TypingBubble({ label = "Typing" }: { label?: string }) {
  return (
    <div className="flex justify-start" role="status" aria-label={label}>
      <div className="flex items-center gap-1 rounded-2xl rounded-bl-md border border-slate-200/80 bg-white px-3.5 py-3 shadow-sm">
        {[0, 150, 300].map((d) => (
          <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${d}ms` }} />
        ))}
      </div>
    </div>
  );
}

/** Scroll container that follows new messages. */
export function Transcript({ children, className, deps }: { children: ReactNode; className?: string; deps: unknown[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return (
    <div ref={ref} className={cn("flex-1 space-y-3 overflow-y-auto overscroll-contain", className)} aria-live="polite">
      {children}
    </div>
  );
}

/** Horizontal row of suggestion chips. */
export function SuggestionChips({ items, onPick, disabled }: { items: { label: string; value: string }[]; onPick: (value: string) => void; disabled?: boolean }) {
  return (
    <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      {items.map((s) => (
        <button
          key={s.label}
          type="button"
          disabled={disabled}
          onClick={() => onPick(s.value)}
          className="min-h-9 shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}
