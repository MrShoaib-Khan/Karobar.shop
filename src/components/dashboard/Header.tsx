"use client";

import { Menu } from "lucide-react";
import { usePathname } from "next/navigation";

import { useInboxBadge } from "@/components/inbox/hooks";
import { useMe } from "@/hooks/useMe";

import NotificationBell from "./NotificationBell";
import UserMenu from "./UserMenu";
import { titleForPath } from "./nav";

/** Top bar: menu button (below lg), page title / business name, bell, account menu. */
export default function Header({ onMenuClick, menuOpen }: { onMenuClick: () => void; menuOpen: boolean }) {
  const pathname = usePathname();
  const { data } = useMe();
  const title = titleForPath(pathname);
  const inboxCount = useInboxBadge();

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur-xl lg:static lg:mb-5 lg:rounded-2xl lg:border lg:border-white/80 lg:shadow-sm">
      <div className="flex h-16 items-center gap-2 px-3 sm:px-4 lg:h-[68px] lg:px-5">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label={inboxCount ? `Open menu (${inboxCount} ${inboxCount === 1 ? "chat needs" : "chats need"} you)` : "Open menu"}
          aria-controls="dashboard-sidebar"
          aria-expanded={menuOpen}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 lg:hidden"
        >
          <span className="relative">
            <Menu size={22} />
            {inboxCount > 0 && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" aria-hidden />}
          </span>
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] font-medium uppercase tracking-wide text-slate-400 lg:hidden">{data?.user.businessName || "Karobar.shop"}</p>
          <p className="truncate text-base font-bold text-slate-900 lg:hidden">{title}</p>
          <div className="hidden items-center gap-2 text-sm lg:flex">
            <span className="font-medium text-slate-400">{data?.user.businessName || "Karobar.shop"}</span>
            <span className="text-slate-300">/</span>
            <span className="font-bold text-slate-800">{title}</span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <NotificationBell />
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
