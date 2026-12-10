"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { useBodyScrollLock } from "@/hooks/useBodyScrollLock";
import { useMe } from "@/hooks/useMe";
import { isApiError } from "@/lib/fetcher";

import Header from "./Header";
import ImpersonationBanner from "./ImpersonationBanner";
import Sidebar from "./Sidebar";

/** Responsive dashboard frame: drawer sidebar below lg, fixed sidebar on lg+. */
export default function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Close the drawer on navigation (state adjusted during render, not in an effect).
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setDrawerOpen(false);
  }

  useBodyScrollLock(drawerOpen);

  // Session expired or account removed → back to login.
  const me = useMe();
  useEffect(() => {
    if (isApiError(me.error) && me.error.status === 401) {
      window.location.replace(`/auth/login?next=${encodeURIComponent(window.location.pathname)}`);
    }
  }, [me.error]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawerOpen(false);
    const desktop = window.matchMedia("(min-width: 1024px)");
    const onResize = () => desktop.matches && setDrawerOpen(false);
    document.addEventListener("keydown", onKey);
    desktop.addEventListener("change", onResize);
    return () => {
      document.removeEventListener("keydown", onKey);
      desktop.removeEventListener("change", onResize);
    };
  }, [drawerOpen]);

  return (
    <div className="min-h-dvh overflow-x-clip bg-surface">
      <Sidebar open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <div className="min-h-dvh lg:pl-[260px]">
        <ImpersonationBanner />
        <Header onMenuClick={() => setDrawerOpen(true)} menuOpen={drawerOpen} />
        <main className="mx-auto w-full max-w-[1800px] px-3 pb-10 pt-4 sm:px-5 lg:px-6 lg:pt-0">{children}</main>
      </div>
    </div>
  );
}
