"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronDown, LogOut, Settings, ShoppingBag, X } from "lucide-react";

import { useInboxBadge } from "@/components/inbox/hooks";
import { useLogout, useMe } from "@/hooks/useMe";
import { cn } from "@/lib/cn";

import { NAV_GROUPS, isActivePath, type NavItem } from "./nav";
import { UserAvatar } from "./UserAvatar";

function NavEntry({ item, pathname, onNavigate }: { item: NavItem; pathname: string; onNavigate: () => void }) {
  const childActive = item.children?.some((c) => isActivePath(pathname, c.href)) ?? false;
  const [open, setOpen] = useState(childActive);
  const Icon = item.icon;

  if (item.soon) {
    return (
      <div aria-disabled="true" className="flex min-h-11 cursor-default items-center gap-3 rounded-xl px-3 text-[13px] font-medium text-emerald-50/40">
        <Icon size={19} strokeWidth={1.9} aria-hidden />
        <span className="flex-1">{item.label}</span>
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-emerald-100/70">Coming soon</span>
      </div>
    );
  }

  if (item.children?.length) {
    return (
      <div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={cn(
            "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[13px] font-medium transition",
            childActive ? "bg-white/[0.09] text-white" : "text-emerald-50/80 hover:bg-white/[0.07] hover:text-white"
          )}
        >
          <Icon size={19} strokeWidth={childActive ? 2.4 : 1.9} className={childActive ? "text-emerald-300" : "text-emerald-100/70"} aria-hidden />
          <span className="flex-1">{item.label}</span>
          <ChevronDown size={15} className={cn("text-emerald-100/50 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
        {open && (
          <div className="ml-[22px] mt-1 space-y-0.5 border-l border-emerald-500/20 pl-3">
            {item.children.map((child) => {
              const active = pathname === child.href;
              return (
                <Link
                  key={child.href}
                  href={child.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-10 items-center gap-2 rounded-lg px-3 text-xs transition",
                    active ? "bg-emerald-500/15 font-semibold text-emerald-300" : "text-emerald-100/60 hover:bg-white/[0.05] hover:text-white"
                  )}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", active ? "bg-emerald-400" : "bg-emerald-100/30")} aria-hidden />
                  {child.label}
                </Link>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  const active = isActivePath(pathname, item.href!);
  return (
    <Link
      href={item.href!}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex min-h-11 items-center gap-3 overflow-hidden rounded-xl px-3 text-[13px] font-medium transition",
        active
          ? "bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-950/30"
          : "text-emerald-50/80 hover:bg-white/[0.07] hover:text-white"
      )}
    >
      {active && <span className="absolute bottom-2 left-0 top-2 w-1 rounded-r-full bg-lime-300" aria-hidden />}
      <Icon size={19} strokeWidth={active ? 2.5 : 1.9} className={active ? "text-white" : "text-emerald-100/70 group-hover:text-emerald-300"} aria-hidden />
      <span className="flex-1">{item.label}</span>
      {item.count === "inbox" && <InboxCount active={active} />}
      {item.badge && <span className="rounded-full bg-violet-500 px-2 py-0.5 text-[10px] font-bold text-white">{item.badge}</span>}
    </Link>
  );
}

/** Chats that are unread or waiting for the seller's reply. */
function InboxCount({ active }: { active: boolean }) {
  const count = useInboxBadge();
  if (!count) return null;
  return (
    <span
      className={cn("flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold", active ? "bg-white text-emerald-700" : "bg-lime-300 text-emerald-950")}
      aria-label={`${count} ${count === 1 ? "chat needs" : "chats need"} you`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

/**
 * Fixed sidebar on lg+; slide-in drawer below lg (controlled by DashboardShell).
 */
export default function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const { data } = useMe();
  const logout = useLogout();
  const [menuOpen, setMenuOpen] = useState(false);
  const user = data?.user;

  return (
    <>
      {/* overlay (phones/tablets) */}
      <div
        aria-hidden
        onClick={onClose}
        className={cn("fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] transition-opacity lg:hidden", open ? "opacity-100" : "pointer-events-none opacity-0")}
      />
      <aside
        id="dashboard-sidebar"
        aria-label="Main navigation"
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex h-dvh w-[272px] max-w-[85vw] flex-col overflow-hidden border-r border-emerald-800/60 bg-gradient-to-b from-[#003d35] via-sidebar to-sidebar-dark text-white shadow-2xl shadow-emerald-950/20 transition-[transform,visibility] duration-200 lg:visible lg:w-[260px] lg:translate-x-0",
          open ? "visible translate-x-0" : "invisible -translate-x-full"
        )}
      >
        {/* Logo */}
        <div className="flex h-[72px] shrink-0 items-center gap-3 border-b border-white/[0.08] px-5 lg:h-[80px]">
          <Link href="/dashboard" onClick={onClose} className="flex flex-1 items-center gap-3">
            <span className="relative flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-lg shadow-emerald-500/20">
              <ShoppingBag size={24} strokeWidth={2.2} aria-hidden />
              <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-[#003d35] bg-lime-300" aria-hidden />
            </span>
            <span>
              <span className="block text-[18px] font-extrabold tracking-tight">
                Karobar<span className="text-emerald-400">.shop</span>
              </span>
              <span className="mt-0.5 block text-[11px] tracking-wide text-emerald-200/70">Sell · Manage · Grow</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="flex h-11 w-11 items-center justify-center rounded-full text-emerald-100/80 hover:bg-white/10 lg:hidden"
          >
            <X size={20} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-5 pt-4 [scrollbar-color:#176c5b_transparent] [scrollbar-width:thin]">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[1.5px] text-emerald-200/40">{group.title}</p>
              <div className="space-y-0.5">
                {group.items.map((item) => (
                  <NavEntry key={item.label} item={item} pathname={pathname} onNavigate={onClose} />
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* Profile */}
        <div className="relative shrink-0 border-t border-white/[0.08] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {menuOpen && (
            <div className="absolute bottom-[76px] left-3 right-3 z-50 rounded-xl border border-emerald-700 bg-[#064c40] p-1.5 shadow-2xl">
              <Link
                href="/dashboard/settings"
                onClick={() => {
                  setMenuOpen(false);
                  onClose();
                }}
                className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-emerald-50 hover:bg-white/10"
              >
                <Settings size={16} aria-hidden />
                Settings
              </Link>
              <button
                type="button"
                onClick={() => logout.mutate()}
                disabled={logout.isPending}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm text-red-300 hover:bg-red-500/10"
              >
                <LogOut size={16} aria-hidden />
                {logout.isPending ? "Signing out…" : "Sign out"}
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            className="flex w-full items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.04] p-2.5 text-left transition hover:border-emerald-400/30 hover:bg-white/[0.08]"
          >
            <UserAvatar name={user?.fullName} logoUrl={user?.businessProfile?.logoUrl} className="border-2 border-emerald-400/50" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-bold text-white">{user?.fullName ?? "Loading…"}</span>
              <span className="mt-0.5 block truncate text-[11px] text-emerald-200/60">{user?.businessName || "Business owner"}</span>
            </span>
            <ChevronDown size={16} className={cn("text-emerald-100/60 transition", menuOpen && "rotate-180")} aria-hidden />
          </button>
        </div>
      </aside>
    </>
  );
}
