import { ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

import ImpersonationBanner from "@/components/dashboard/ImpersonationBanner";
import UserMenu from "@/components/dashboard/UserMenu";
import AppProviders from "@/components/providers/AppProviders";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AppProviders>
      <div className="min-h-dvh overflow-x-clip bg-surface">
        <ImpersonationBanner />
        <header className="sticky top-0 z-30 border-b border-emerald-900/40 bg-sidebar text-white">
          <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
              <ShieldCheck size={20} aria-hidden />
            </span>
            <p className="flex-1 font-extrabold tracking-tight">
              Karobar<span className="text-emerald-400">.shop</span> <span className="font-medium text-emerald-200/70">Admin</span>
            </p>
            <UserMenu />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-6">{children}</main>
      </div>
    </AppProviders>
  );
}
