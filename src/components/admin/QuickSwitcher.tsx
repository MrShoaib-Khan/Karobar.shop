"use client";

import { ArrowRight, CornerDownLeft, Info, Loader2, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { Badge } from "@/components/ui";
import { useBodyScrollLock } from "@/hooks/useBodyScrollLock";
import { cn } from "@/lib/cn";
import type { SwitcherItem } from "@/services/admin/sellers";

import { SELLER_STATUS_BADGE, displayPhone, useSellerSearch, useSwitchInto } from "./lib";
import { SellerAvatar } from "./SellerAvatar";

const SwitcherContext = createContext<{ open: () => void }>({ open: () => {} });
export const useQuickSwitcher = () => useContext(SwitcherContext);

/** Provides the account switcher (Ctrl/⌘K) to the whole admin console. */
export function QuickSwitcherProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const value = useMemo(() => ({ open: () => setOpen(true) }), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <SwitcherContext.Provider value={value}>
      {children}
      {open && <QuickSwitcher onClose={() => setOpen(false)} />}
    </SwitcherContext.Provider>
  );
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

function QuickSwitcher({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const query = useDebounced(q.trim(), 180);
  const { data, isFetching, isLoading } = useSellerSearch(query);
  const switchInto = useSwitchInto();
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useBodyScrollLock(true);

  const items = useMemo(() => data?.items ?? [], [data]);
  const [lastQuery, setLastQuery] = useState(query);
  if (lastQuery !== query) {
    setLastQuery(query);
    setActive(0);
  }

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const canSwitch = (s: SwitcherItem) => s.status === "active";
  const openDetails = useCallback(
    (s: SwitcherItem) => {
      onClose();
      router.push(`/admin/sellers/${s.id}`);
    },
    [onClose, router]
  );
  const choose = useCallback(
    (s: SwitcherItem, details = false) => {
      if (details || !canSwitch(s)) openDetails(s);
      else switchInto.mutate(s.id);
    },
    [openDetails, switchInto]
  );

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && items[active]) {
      e.preventDefault();
      choose(items[active], e.shiftKey || e.metaKey || e.ctrlKey);
    }
  };

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-stretch justify-center sm:items-start sm:p-4 sm:pt-[12vh]" onKeyDown={onKeyDown}>
      <div className="animate-fade-in absolute inset-0 bg-slate-900/50 backdrop-blur-[2px]" aria-hidden onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Switch to a seller account"
        className="animate-slide-up relative flex h-dvh w-full flex-col overflow-hidden bg-white shadow-pop sm:h-auto sm:max-h-[70vh] sm:max-w-xl sm:rounded-2xl"
      >
        <div className="flex items-center gap-2 border-b border-slate-100 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4 sm:pt-0">
          <Search size={20} className="shrink-0 text-slate-400" aria-hidden />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search business, name, phone, email or city"
            aria-label="Search sellers"
            role="combobox"
            aria-expanded="true"
            aria-controls="switcher-results"
            aria-activedescendant={items[active] ? `switcher-${items[active].id}` : undefined}
            className="h-14 min-w-0 flex-1 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400 sm:h-16"
            style={{ outline: "none", boxShadow: "none" }}
            autoComplete="off"
            enterKeyHint="go"
          />
          {isFetching && <Loader2 size={18} className="animate-spin text-slate-400" aria-hidden />}
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-2">
          <p className="px-3 pb-1.5 pt-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">{data?.recent ? "Recently opened" : "Sellers"}</p>
          {isLoading ? (
            <div className="space-y-2 p-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <p className="px-3 py-10 text-center text-sm text-slate-500">No seller matches “{q}”. Try a phone number or city.</p>
          ) : (
            <ul id="switcher-results" ref={listRef} role="listbox" aria-label="Sellers" className="space-y-0.5">
              {items.map((s, i) => {
                const badge = SELLER_STATUS_BADGE[s.status];
                const selected = i === active;
                const pending = switchInto.isPending && switchInto.variables === s.id;
                return (
                  <li key={s.id} id={`switcher-${s.id}`} role="option" aria-selected={selected} data-index={i} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => choose(s)}
                      onMouseMove={() => setActive(i)}
                      disabled={switchInto.isPending}
                      className={cn("flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl px-2.5 py-2 text-left transition", selected ? "bg-emerald-50" : "hover:bg-slate-50")}
                    >
                      <SellerAvatar name={s.businessName} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-[15px] font-semibold text-slate-900 sm:text-sm">{s.businessName}</span>
                          {s.status !== "active" && (
                            <Badge tone={badge.tone} className="shrink-0">
                              {badge.label}
                            </Badge>
                          )}
                        </span>
                        <span className="block truncate text-xs text-slate-500">{[s.fullName, s.city, displayPhone(s.phone)].filter(Boolean).join(" · ")}</span>
                      </span>
                      {pending ? (
                        <Loader2 size={18} className="shrink-0 animate-spin text-emerald-600" aria-hidden />
                      ) : canSwitch(s) ? (
                        <span className={cn("hidden shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold sm:inline-flex", selected ? "bg-emerald-600 text-white" : "text-emerald-700")}>
                          Switch in <ArrowRight size={14} aria-hidden />
                        </span>
                      ) : null}
                      {canSwitch(s) && <ArrowRight size={18} className="shrink-0 text-emerald-600 sm:hidden" aria-hidden />}
                    </button>
                    <button
                      type="button"
                      onClick={() => openDetails(s)}
                      aria-label={`Open ${s.businessName} details`}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Info size={18} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="px-3 pb-3 pt-4 text-center text-xs text-slate-400 sm:hidden">Tap a seller to open Karobar exactly as they see it. Tap ⓘ for their details.</p>
        </div>

        <div className="hidden items-center gap-4 border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500 sm:flex">
          <span className="inline-flex items-center gap-1.5">
            <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 font-sans">↑↓</kbd> move
          </span>
          <span className="inline-flex items-center gap-1.5">
            <kbd className="inline-flex items-center rounded border border-slate-200 bg-slate-50 px-1.5 font-sans">
              <CornerDownLeft size={11} aria-hidden />
            </kbd>
            switch in
          </span>
          <span className="inline-flex items-center gap-1.5">
            <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 font-sans">Shift ↵</kbd> details
          </span>
          <span className="ml-auto inline-flex items-center gap-1.5">
            <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 font-sans">Esc</kbd> close
          </span>
        </div>
      </div>
    </div>,
    document.body
  );
}
