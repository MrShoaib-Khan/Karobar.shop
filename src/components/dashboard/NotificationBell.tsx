"use client";

import { Bell, CheckCheck, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { NotificationItem } from "@/components/notifications/NotificationItem";
import { useBellNotifications, useMarkAllRead, useMarkRead, type NotificationDTO } from "@/components/notifications/hooks";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui";
import { useBodyScrollLock } from "@/hooks/useBodyScrollLock";
import { cn } from "@/lib/cn";

const PHONE = "(max-width: 639px)";
function useIsPhone() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(PHONE);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(PHONE).matches,
    () => false
  );
}

/**
 * Header bell: unread count, the latest 10 (dropdown on sm+, a sheet under the header on phones),
 * mark read / mark all read, and a link to the full list. Polls every 30 s while the tab is visible.
 */
export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // Where the panel goes (fixed, from the bell's position): it lives in a portal so page content never covers it.
  const [pos, setPos] = useState({ top: 64, right: 12 });
  const pathname = usePathname();
  const { data, isLoading, isError, refetch, dataUpdatedAt } = useBellNotifications();
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const unread = data?.unread ?? 0;

  // Close on navigation.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  const phone = useIsPhone();
  useBodyScrollLock(open && phone);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !panelRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const openItem = (n: NotificationDTO) => {
    if (!n.read) markRead.mutate({ id: n.id });
    setOpen(false);
  };

  const badge = unread > 9 ? "9+" : String(unread);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setPos({ top: Math.round(r.bottom + 10), right: Math.max(12, Math.round(window.innerWidth - r.right)) });
          setOpen((v) => !v);
          if (!open) void refetch();
        }}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={cn("relative flex h-11 w-11 items-center justify-center rounded-full border bg-white text-slate-600 transition hover:bg-slate-50", open ? "border-emerald-200 text-emerald-700" : "border-slate-100")}
      >
        <Bell size={19} aria-hidden />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white" aria-hidden>
            {badge}
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <div ref={panelRef}>
            {/* Phone: dim the page behind the sheet. */}
            <div className="fixed inset-x-0 bottom-0 z-40 bg-slate-900/30 sm:hidden" style={{ top: pos.top }} aria-hidden onClick={() => setOpen(false)} />
            <div
              role="dialog"
              aria-label="Notifications"
              style={phone ? { top: pos.top, maxHeight: `calc(100dvh - ${pos.top}px)` } : { top: pos.top, right: pos.right, maxHeight: `min(560px, calc(100dvh - ${pos.top + 16}px))` }}
              className="fixed inset-x-0 z-50 flex flex-col overflow-hidden rounded-b-2xl border-b border-slate-200 bg-white shadow-pop sm:inset-x-auto sm:w-[400px] sm:rounded-2xl sm:border"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-slate-900">Notifications</h3>
                  {unread > 0 && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700">{unread} new</span>}
                </div>
                <div className="flex items-center gap-1">
                  {unread > 0 && (
                    <button type="button" onClick={() => markAll.mutate(undefined)} className="flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">
                      <CheckCheck size={15} aria-hidden /> Mark all read
                    </button>
                  )}
                  <button type="button" onClick={() => setOpen(false)} aria-label="Close notifications" className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 sm:hidden">
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                {isLoading && !data ? (
                  <div className="p-4">
                    <SkeletonList rows={4} />
                  </div>
                ) : isError && !data ? (
                  <ErrorState onRetry={() => void refetch()} className="py-8" />
                ) : !data?.items.length ? (
                  <EmptyState icon={Bell} title="You're all caught up" description="New orders, failed deliveries, payments and returns show up here." className="py-10" />
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {data.items.map((n) => (
                      <li key={n.id}>
                        <NotificationItem n={n} onOpen={openItem} compact now={dataUpdatedAt || 0} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <Link href="/dashboard/notifications" onClick={() => setOpen(false)} className="flex min-h-12 items-center justify-center border-t border-slate-100 text-sm font-semibold text-emerald-700 hover:bg-emerald-50/60">
                See all notifications
              </Link>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
