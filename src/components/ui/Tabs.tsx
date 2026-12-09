"use client";

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

import { cn } from "@/lib/cn";

export interface TabItem<V extends string = string> {
  value: V;
  label: ReactNode;
  /** Small count bubble, e.g. number of pending orders. */
  count?: number;
}

/**
 * Horizontal tabs (scroll sideways on phones). Controlled: pass `value` + `onChange`.
 * The selected tab is scrolled into view, e.g. "Returned" opened from a link on a phone.
 */
export function Tabs<V extends string>({
  items,
  value,
  onChange,
  className,
  ariaLabel = "Tabs",
  bleed = true,
}: {
  items: TabItem<V>[];
  value: V;
  onChange: (value: V) => void;
  className?: string;
  ariaLabel?: string;
  /** Stretch to the edges of a card body on phones (-mx-4). Turn off when the tabs sit on the page itself. */
  bleed?: boolean;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const scroller = useRef<HTMLDivElement>(null);
  const firstScroll = useRef(true);
  const selectedIndex = items.findIndex((item) => item.value === value);
  // Counts arrive after the first paint and widen the tabs, so re-check when they change.
  const layoutKey = items.map((item) => `${item.value}:${item.count ?? ""}`).join("|");

  // Keep the selected tab visible inside the strip (horizontal only — never scrolls the page).
  useEffect(() => {
    const strip = scroller.current;
    const tab = refs.current[selectedIndex];
    if (!strip || !tab || strip.scrollWidth <= strip.clientWidth) return;
    const left = tab.offsetLeft; // the strip is the offsetParent (relative)
    const visible = left >= strip.scrollLeft && left + tab.offsetWidth <= strip.scrollLeft + strip.clientWidth;
    if (!visible) {
      const target = left - (strip.clientWidth - tab.offsetWidth) / 2;
      strip.scrollTo({ left: Math.max(0, target), behavior: firstScroll.current ? "auto" : "smooth" });
    }
    firstScroll.current = false;
  }, [selectedIndex, layoutKey]);

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    let next = -1;
    if (e.key === "ArrowRight") next = (index + 1) % items.length;
    if (e.key === "ArrowLeft") next = (index - 1 + items.length) % items.length;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = items.length - 1;
    if (next >= 0) {
      e.preventDefault();
      refs.current[next]?.focus();
      onChange(items[next].value);
    }
  };

  return (
    <div ref={scroller} className={cn("relative overflow-x-auto [scrollbar-width:none]", bleed && "-mx-4 px-4 sm:mx-0 sm:px-0", className)}>
      <div role="tablist" aria-label={ariaLabel} className="inline-flex min-w-full gap-1 border-b border-slate-200">
        {items.map((item, i) => {
          const selected = item.value === value;
          return (
            <button
              key={item.value}
              ref={(el) => {
                refs.current[i] = el;
              }}
              role="tab"
              type="button"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(item.value)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={cn(
                "relative flex h-11 shrink-0 items-center gap-2 whitespace-nowrap px-3 text-sm font-semibold transition",
                selected ? "text-emerald-700" : "text-slate-500 hover:text-slate-800"
              )}
            >
              {item.label}
              {item.count !== undefined && (
                <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", selected ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600")}>
                  {item.count}
                </span>
              )}
              {selected && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-emerald-600" aria-hidden />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
