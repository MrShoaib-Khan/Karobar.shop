"use client";

import Link from "next/link";
import { ChevronDown, LogOut, Settings } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useLogout, useMe } from "@/hooks/useMe";
import { cn } from "@/lib/cn";

import { UserAvatar } from "./UserAvatar";

/** Avatar button with name/business and a menu (Settings, Sign out). */
export default function UserMenu() {
  const { data } = useMe();
  const logout = useLogout();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const user = data?.user;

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
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Account menu"
        className="flex h-11 items-center gap-2 rounded-full border border-slate-100 bg-white p-0.5 pr-0.5 transition hover:border-emerald-200 sm:pr-3"
      >
        <UserAvatar name={user?.fullName} logoUrl={user?.businessProfile?.logoUrl} className="h-10 w-10" />
        <span className="hidden min-w-0 text-left sm:block">
          <span className="block max-w-[140px] truncate text-xs font-bold text-slate-800">{user?.fullName ?? "…"}</span>
          <span className="block max-w-[140px] truncate text-[11px] text-slate-500">{user?.businessName}</span>
        </span>
        <ChevronDown size={15} className={cn("hidden text-slate-400 transition sm:block", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <div role="menu" className="absolute right-0 top-14 z-50 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-pop">
          <div className="border-b border-slate-100 px-3 pb-3 pt-2">
            <p className="truncate text-sm font-bold text-slate-900">{user?.fullName}</p>
            <p className="truncate text-xs text-slate-500">{user?.businessName}</p>
            <p className="truncate text-xs text-slate-400">{user?.email ?? user?.phoneNumber}</p>
          </div>
          <Link
            role="menuitem"
            href="/dashboard/settings"
            onClick={() => setOpen(false)}
            className="mt-1 flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-slate-700 hover:bg-slate-50"
          >
            <Settings size={16} aria-hidden />
            Settings
          </Link>
          <button
            role="menuitem"
            type="button"
            onClick={() => logout.mutate()}
            disabled={logout.isPending}
            className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-red-600 hover:bg-red-50"
          >
            <LogOut size={16} aria-hidden />
            {logout.isPending ? "Signing out…" : "Sign out"}
          </button>
        </div>
      )}
    </div>
  );
}
