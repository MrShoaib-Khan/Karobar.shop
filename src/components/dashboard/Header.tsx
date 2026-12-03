
"use client";

import { useEffect, useRef, useState } from "react";
import {
  Search,
  Bell,
  Moon,
  Sun,
  ChevronDown,
  CheckCheck,
  Package,
  ShoppingCart,
  Users,
  Settings,
  X,
  Command,
  HelpCircle,
  Store,
  ExternalLink,
  MapPin,
} from "lucide-react";

const notifications = [
  {
    id: 1,
    title: "New order received",
    description: "Order #1005 from Ayesha Khan",
    time: "2 minutes ago",
    icon: ShoppingCart,
    color: "bg-emerald-100 text-emerald-600",
  },
  {
    id: 2,
    title: "Low stock alert",
    description: "Wireless Earbuds are running low",
    time: "15 minutes ago",
    icon: Package,
    color: "bg-orange-100 text-orange-600",
  },
  {
    id: 3,
    title: "New customer registered",
    description: "A new customer joined your store",
    time: "1 hour ago",
    icon: Users,
    color: "bg-blue-100 text-blue-600",
  },
];

export default function Header() {
  const [search, setSearch] = useState("");
  const [showNotifications, setShowNotifications] = useState(false);
  const [showRegion, setShowRegion] = useState(false);
  const [dark, setDark] = useState(false);
  const [read, setRead] = useState<number[]>([]);

  const searchRef = useRef<HTMLInputElement>(null);

  const unreadCount = notifications.filter(
    (item) => !read.includes(item.id)
  ).length;

  // Ctrl + K / Cmd + K search shortcut
  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }

      if (event.key === "Escape") {
        setShowNotifications(false);
        setShowRegion(false);
        searchRef.current?.blur();
      }
    };

    window.addEventListener("keydown", handleShortcut);

    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  return (
    <header className="sticky top-0 z-30 mb-5">
      <div className="flex min-h-[68px] items-center justify-between gap-3 rounded-2xl border border-white/80 bg-white/90 px-4 py-3 shadow-sm backdrop-blur-xl md:px-5">

        {/* LEFT SIDE */}
        <div className="flex min-w-0 flex-1 items-center gap-4">

          {/* Breadcrumb */}
          <div className="hidden shrink-0 items-center gap-2 text-sm md:flex">
            <span className="font-medium text-slate-400">
              Pages
            </span>
            <span className="text-slate-300">/</span>
            <span className="font-bold text-slate-800">
              Dashboard
            </span>
          </div>

          {/* SEARCH */}
          <div className="relative w-full max-w-[430px]">
            <Search
              size={19}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
            />

            <input
              ref={searchRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products, orders, customers..."
              className="h-11 w-full rounded-full border border-slate-200 bg-slate-50/80 pl-11 pr-16 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 hover:border-emerald-300 focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/10"
            />

            {search ? (
              <button
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-200"
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            ) : (
              <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-1 text-[10px] text-slate-400">
                <Command size={11} />
                K
              </div>
            )}
          </div>
        </div>

        {/* RIGHT SIDE */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">

          {/* HELP */}
          <button
            title="Help center"
            className="hidden h-10 w-10 items-center justify-center rounded-full text-slate-500 transition hover:bg-emerald-50 hover:text-emerald-600 sm:flex"
          >
            <HelpCircle size={19} />
          </button>

          {/* NOTIFICATIONS */}
          <div className="relative">
            <button
              onClick={() => {
                setShowNotifications(!showNotifications);
                setShowRegion(false);
              }}
              aria-label="Notifications"
              aria-expanded={showNotifications}
              className={`relative flex h-10 w-10 items-center justify-center rounded-full border transition ${
                showNotifications
                  ? "border-emerald-200 bg-emerald-50 text-emerald-600"
                  : "border-slate-100 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Bell size={19} />

              {unreadCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-[19px] min-w-[19px] items-center justify-center rounded-full border-2 border-white bg-red-500 px-1 text-[9px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* NOTIFICATION DROPDOWN */}
            {showNotifications && (
              <div className="absolute right-0 top-14 z-50 w-[340px] max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10">

                <div className="flex items-center justify-between border-b border-slate-100 p-4">
                  <div>
                    <h3 className="font-bold text-slate-900">
                      Notifications
                    </h3>
                    <p className="mt-1 text-xs text-slate-400">
                      {unreadCount} unread messages
                    </p>
                  </div>

                  <button
                    onClick={() =>
                      setRead(notifications.map((item) => item.id))
                    }
                    className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600 hover:text-emerald-700"
                  >
                    <CheckCheck size={14} />
                    Mark all read
                  </button>
                </div>

                <div className="max-h-[330px] overflow-y-auto">
                  {notifications.map((item) => {
                    const Icon = item.icon;
                    const isRead = read.includes(item.id);

                    return (
                      <button
                        key={item.id}
                        onClick={() =>
                          setRead((prev) => [...prev, item.id])
                        }
                        className={`flex w-full gap-3 border-b border-slate-50 p-4 text-left transition hover:bg-slate-50 ${
                          !isRead ? "bg-emerald-50/30" : ""
                        }`}
                      >
                        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.color}`}>
                          <Icon size={19} />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-800">
                            {item.title}
                          </p>
                          <p className="mt-1 text-[11px] text-slate-500">
                            {item.description}
                          </p>
                          <p className="mt-2 text-[10px] text-slate-400">
                            {item.time}
                          </p>
                        </div>

                        {!isRead && (
                          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                        )}
                      </button>
                    );
                  })}
                </div>

                <button className="w-full bg-slate-50 p-3 text-xs font-bold text-emerald-700 hover:bg-emerald-50">
                  View all notifications →
                </button>
              </div>
            )}
          </div>

          {/* DARK MODE */}
          <button
            onClick={() => setDark(!dark)}
            title="Toggle theme preview"
            aria-label="Toggle dark mode"
            aria-pressed={dark}
            className={`flex h-10 w-10 items-center justify-center rounded-full border transition ${
              dark
                ? "border-slate-700 bg-slate-800 text-yellow-300"
                : "border-slate-100 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {dark ? <Sun size={19} /> : <Moon size={19} />}
          </button>

          {/* REGION SELECTOR */}
          <div className="relative">
            <button
              onClick={() => {
                setShowRegion(!showRegion);
                setShowNotifications(false);
              }}
              aria-expanded={showRegion}
              className="flex h-10 items-center gap-2 rounded-full border border-slate-100 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:border-emerald-200 hover:bg-emerald-50"
            >
              <span className="text-lg">🇵🇰</span>
              <span className="hidden sm:block">PK</span>
              <ChevronDown
                size={15}
                className={`text-slate-400 transition ${
                  showRegion ? "rotate-180" : ""
                }`}
              />
            </button>

            {showRegion && (
              <div className="absolute right-0 top-14 z-50 w-52 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Store region
                </p>

                <button
                  onClick={() => setShowRegion(false)}
                  className="flex w-full items-center gap-3 rounded-lg bg-emerald-50 px-3 py-3 text-left text-sm font-semibold text-emerald-700"
                >
                  🇵🇰 Pakistan
                  <CheckCheck size={15} className="ml-auto" />
                </button>
              </div>
            )}
          </div>

        </div>
      </div>
    </header>
  );
}
