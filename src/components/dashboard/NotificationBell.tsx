"use client";

import { Bell } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { EmptyState } from "@/components/ui";

/**
 * Notifications bell (slot). Phase 4A replaces the empty panel with real data from
 * the Notification model; keep the button + dropdown shape.
 */
export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Notifications"
        aria-expanded={open}
        className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-100 bg-white text-slate-600 transition hover:bg-slate-50"
      >
        <Bell size={19} />
      </button>
      {open && (
        <div className="fixed inset-x-3 top-[68px] z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-pop sm:absolute sm:inset-x-auto sm:right-0 sm:top-14 sm:w-[340px]">
          <div className="border-b border-slate-100 px-4 py-3">
            <h3 className="font-bold text-slate-900">Notifications</h3>
          </div>
          <EmptyState title="You're all caught up" description="New orders, low stock and returns will show up here." className="py-8" />
        </div>
      )}
    </div>
  );
}
