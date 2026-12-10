"use client";

import { LogOut, Menu, Search, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import ImpersonationBanner from "@/components/dashboard/ImpersonationBanner";
import { useBodyScrollLock } from "@/hooks/useBodyScrollLock";
import { useLogout } from "@/hooks/useMe";
import { cn } from "@/lib/cn";
import { isApiError } from "@/lib/fetcher";

import { useAdminMe } from "./lib";
import { ADMIN_NAV, adminTitle, isAdminActive } from "./nav";
import { QuickSwitcherProvider, useQuickSwitcher } from "./QuickSwitcher";
import { SellerAvatar } from "./SellerAvatar";

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/admin" className="flex min-w-0 items-center gap-2.5">
      <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-lg shadow-emerald-500/20">
        <ShieldCheck size={21} strokeWidth={2.3} aria-hidden className="text-white" />
      </span>
      <span className="min-w-0">
        <span className={cn("block truncate font-extrabold tracking-tight text-white", compact ? "text-base" : "text-[17px]")}>
          Karobar<span className="text-emerald-400">.shop</span>
        </span>
        <span className="block text-[11px] font-semibold uppercase tracking-[1.5px] text-emerald-200/70">Admin</span>
      </span>
    </Link>
  );
}

function SwitchButton({ className }: { className?: string }) {
  const { open } = useQuickSwitcher();
  return (
    <button
      type="button"
      onClick={open}
      className={cn(
        "flex h-11 w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.07] px-3 text-left text-sm text-emerald-50/80 transition hover:border-emerald-400/40 hover:bg-white/10",
        className
      )}
    >
      <Search size={17} aria-hidden />
      <span className="flex-1">Switch to a seller…</span>
      <kbd className="rounded-md bg-white/10 px-1.5 py-0.5 font-sans text-[11px] text-emerald-100/80">Ctrl K</kbd>
    </button>
  );
}

function SideNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="space-y-0.5" aria-label="Admin">
      {ADMIN_NAV.map((item) => {
        const active = isAdminActive(pathname, item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-[13.5px] font-medium transition",
              active ? "bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-950/30" : "text-emerald-50/80 hover:bg-white/[0.07] hover:text-white"
            )}
          >
            {active && <span className="absolute bottom-2 left-0 top-2 w-1 rounded-r-full bg-lime-300" aria-hidden />}
            <Icon size={19} strokeWidth={active ? 2.4 : 1.9} className={active ? "text-white" : "text-emerald-100/70 group-hover:text-emerald-300"} aria-hidden />
            <span className="flex-1">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function AdminFooter() {
  const { data } = useAdminMe();
  const logout = useLogout();
  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.04] p-2.5">
      <SellerAvatar name={data?.admin.fullName ?? "Admin"} size="sm" className="bg-emerald-400/20 text-emerald-100" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-bold text-white">{data?.admin.fullName ?? "…"}</span>
        <span className="block truncate text-[11px] text-emerald-200/60">{data?.admin.email ?? "Founder"}</span>
      </span>
      <button
        type="button"
        onClick={() => logout.mutate()}
        aria-label="Sign out"
        className="flex h-10 w-10 items-center justify-center rounded-lg text-emerald-100/70 hover:bg-white/10 hover:text-red-300"
      >
        <LogOut size={17} />
      </button>
    </div>
  );
}

const BOTTOM = ["/admin", "/admin/sellers", "switch", "/admin/invites", "more"] as const;

function BottomBar({ onMore, moreOpen }: { onMore: () => void; moreOpen: boolean }) {
  const pathname = usePathname();
  const { open } = useQuickSwitcher();
  const moreActive = !moreOpen && ["/admin/billing", "/admin/invoices", "/admin/charges", "/admin/finance", "/admin/activity"].some((h) => pathname.startsWith(h));
  return (
    <nav
      aria-label="Admin sections"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5">
        {BOTTOM.map((key) => {
          if (key === "switch") {
            return (
              <div key={key} className="flex justify-center">
                <button
                  type="button"
                  onClick={open}
                  aria-label="Switch to a seller account"
                  className="-mt-5 flex h-14 w-14 flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white shadow-lg shadow-emerald-700/30 ring-4 ring-white active:scale-95"
                >
                  <Search size={22} strokeWidth={2.4} aria-hidden />
                </button>
              </div>
            );
          }
          if (key === "more") {
            return (
              <button key={key} type="button" onClick={onMore} aria-expanded={moreOpen} className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold", moreActive || moreOpen ? "text-emerald-700" : "text-slate-500")}>
                <Menu size={21} strokeWidth={moreActive ? 2.4 : 1.9} aria-hidden />
                More
              </button>
            );
          }
          const item = ADMIN_NAV.find((n) => n.href === key)!;
          const active = isAdminActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link key={key} href={item.href} aria-current={active ? "page" : undefined} className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold", active ? "text-emerald-700" : "text-slate-500")}>
              <Icon size={21} strokeWidth={active ? 2.4 : 1.9} aria-hidden />
              {item.label === "Overview" ? "Home" : item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function MoreSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const logout = useLogout();
  useBodyScrollLock(open);
  if (!open) return null;
  const items = ADMIN_NAV.filter((n) => !["/admin", "/admin/sellers", "/admin/invites"].includes(n.href));
  return (
    <div className="fixed inset-0 z-[60] lg:hidden">
      <div className="animate-fade-in absolute inset-0 bg-slate-900/50" aria-hidden onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="More" className="animate-slide-up absolute inset-x-0 bottom-0 rounded-t-3xl bg-white p-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-pop">
        <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-slate-200" aria-hidden />
        <div className="grid grid-cols-2 gap-2">
          {items.map((item) => {
            const Icon = item.icon;
            const active = isAdminActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={cn("flex min-h-[72px] flex-col justify-center gap-1 rounded-2xl border px-4 py-3", active ? "border-emerald-300 bg-emerald-50" : "border-slate-200 bg-white active:bg-slate-50")}
              >
                <Icon size={20} className="text-emerald-600" aria-hidden />
                <span className="text-sm font-bold text-slate-900">{item.label}</span>
                <span className="text-xs text-slate-500">{item.hint}</span>
              </Link>
            );
          })}
        </div>
        <button type="button" onClick={() => logout.mutate()} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold text-red-600 active:bg-red-50">
          <LogOut size={17} aria-hidden />
          Sign out
        </button>
      </div>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setMoreOpen(false);
  }
  const me = useAdminMe();
  useEffect(() => {
    if (!isApiError(me.error)) return;
    if (me.error.status === 401) window.location.replace(`/auth/login?next=${encodeURIComponent(window.location.pathname)}`);
    else if (me.error.status === 403) window.location.replace("/dashboard");
  }, [me.error]);

  return (
    <div className="min-h-dvh overflow-x-clip bg-surface">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[256px] flex-col border-r border-emerald-800/60 bg-gradient-to-b from-[#003d35] via-sidebar to-sidebar-dark lg:flex">
        <div className="flex h-[76px] items-center border-b border-white/[0.08] px-5">
          <Brand />
        </div>
        <div className="px-3 pt-4">
          <SwitchButton />
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <SideNav />
        </div>
        <div className="p-3">
          <AdminFooter />
        </div>
      </aside>

      <div className="min-h-dvh lg:pl-[256px]">
        <ImpersonationBanner />
        {/* Phone header */}
        <header className="sticky top-0 z-30 bg-sidebar text-white lg:hidden">
          <div className="flex h-14 items-center gap-3 px-3">
            <Brand compact />
            <p className="ml-auto truncate text-sm font-semibold text-emerald-100/80">{adminTitle(pathname)}</p>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] px-3 pb-28 pt-4 sm:px-5 lg:px-8 lg:pb-12 lg:pt-7">{children}</main>
      </div>

      <BottomBar onMore={() => setMoreOpen((v) => !v)} moreOpen={moreOpen} />
      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} />
    </div>
  );
}

/** The admin console frame: sidebar on desktop, bottom tabs + a big Switch button on phones. */
export default function AdminShell({ children }: { children: ReactNode }) {
  return (
    <QuickSwitcherProvider>
      <Shell>{children}</Shell>
    </QuickSwitcherProvider>
  );
}


