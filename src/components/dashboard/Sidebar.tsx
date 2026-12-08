
"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  MessageCircle,
  Bot,
  Truck,
  Wallet,
  ChartNoAxesCombined,
  Settings,
  ChevronDown,
  ChevronRight,
  Crown,
  Store,
  Search,
  ShieldCheck,
  Megaphone,
  UserRound,
  LogOut,
  Sparkles,
  ShoppingBag,
} from "lucide-react";

const navigation = [
  {
    title: "MAIN MENU",
    items: [
      {
        label: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboard,
      },
      {
        label: "Products",
        href: "/dashboard/products",
        icon: Package,
      },
      {
        label: "Orders",
        href: "/dashboard/orders",
        icon: ShoppingCart,
        badge: "24",
      },
      {
        label: "Customers",
        href: "/dashboard/customers",
        icon: Users,
      },
    ],
  },
  {
    title: "COMMUNICATION",
    items: [
      {
        label: "Social Channels",
        href: "/integrations",
        icon: MessageCircle,
        children: [
          {
            label: "WhatsApp",
            href: "/integrations/whatsapp",
          },
          {
            label: "Instagram",
            href: "/integrations/instagram",
          },
        ],
      },
      {
        label: "AI Agent",
        href: "/ai-agent",
        icon: Bot,
        badge: "New",
      },
    ],
  },
  {
    title: "BUSINESS MANAGEMENT",
    items: [
      {
        label: "Shipping & Delivery",
        href: "/shipping",
        icon: Truck,
      },
      {
        label: "Payments",
        href: "/payments",
        icon: Wallet,
      },
      {
        label: "Marketing",
        href: "/marketing",
        icon: Megaphone,
        children: [
          {
            label: "Campaigns",
            href: "/marketing/campaigns",
          },
          {
            label: "Discounts",
            href: "/marketing/discounts",
          },
          {
            label: "Promotions",
            href: "/marketing/promotions",
          },
        ],
      },
      {
        label: "Reports & Analytics",
        href: "/reports",
        icon: ChartNoAxesCombined,
        children: [
          {
            label: "Sales Reports",
            href: "/reports/sales",
          },
          {
            label: "Order Reports",
            href: "/reports/orders",
          },
          {
            label: "Performance",
            href: "/reports/performance",
          },
        ],
      },
    ],
  },
];

const settingsItems = [
  {
    label: "General Settings",
    href: "/settings",
    icon: Settings,
  },
  {
    label: "Store Settings",
    href: "/settings/store",
    icon: Store,
  },
  {
    label: "Security",
    href: "/settings/security",
    icon: ShieldCheck,
  },
];

export default function Sidebar() {
  const pathname = usePathname();

  const [expanded, setExpanded] = useState<string[]>([
    "Social Channels",
  ]);

  const [profileOpen, setProfileOpen] = useState(false);

  const toggleMenu = (label: string) => {
    setExpanded((prev) =>
      prev.includes(label)
        ? prev.filter((item) => item !== label)
        : [...prev, label]
    );
  };

 const isActive = (href: string) => {
  if (href === "/dashboard") {
    return pathname === "/dashboard";
  }

  return pathname === href || pathname.startsWith(`${href}/`);
};

  const isGroupActive = (item: (typeof navigation)[number]["items"][number]) =>
    isActive(item.href) || "children" in item &&
    !!item.children?.some((child: any) => isActive(child.href));

  return (
    <aside className="fixed inset-y-0 left-0 z-50 flex h-screen w-[260px] flex-col overflow-hidden border-r border-emerald-800/60 bg-gradient-to-b from-[#003d35] via-[#00372f] to-[#002c27] text-white shadow-2xl shadow-emerald-950/20">

      {/* LOGO */}
      <div className="flex h-[88px] shrink-0 items-center gap-3 border-b border-white/[0.08] px-6">
        <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-lg shadow-emerald-500/20">
          <ShoppingBag size={27} strokeWidth={2.2} />
          <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-[#003d35] bg-lime-300" />
        </div>

        <div>
          <h1 className="text-[19px] font-extrabold tracking-tight">
            Karobar<span className="text-emerald-400">.shop</span>
          </h1>
          <p className="mt-0.5 text-[11px] tracking-wide text-emerald-200/70">
            Sell · Manage · Grow
          </p>
        </div>
      </div>

      {/* STORE SEARCH */}
      <div className="px-4 pb-3 pt-5">
        <button className="flex w-full items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.06] px-3 py-2.5 text-left text-xs text-emerald-100/60 transition hover:bg-white/[0.1]">
          <Search size={16} />
          <span className="flex-1">Quick navigation</span>
          <span className="rounded border border-white/10 px-1.5 py-0.5 text-[9px]">
            ⌘ K
          </span>
        </button>
      </div>

      {/* NAVIGATION */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-5 pt-2 [scrollbar-width:thin] [scrollbar-color:#176c5b_transparent]">
        {navigation.map((group) => (
          <div key={group.title}>
            <p className="mb-2 px-3 text-[10px] font-bold tracking-[1.5px] text-emerald-200/40">
              {group.title}
            </p>

            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isGroupActive(item);
                const open = expanded.includes(item.label);
                const hasChildren = "children" in item && !!item.children?.length;

                return (
                  <div key={item.label}>
                    {hasChildren ? (
                      <button
                        onClick={() => toggleMenu(item.label)}
                        className={`group flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[13px] font-medium transition-all duration-200 ${
                          active
                            ? "bg-white/[0.09] text-white"
                            : "text-emerald-50/80 hover:bg-white/[0.07] hover:text-white"
                        }`}
                      >
                        <Icon
                          size={19}
                          strokeWidth={active ? 2.4 : 1.9}
                          className={active ? "text-emerald-300" : "text-emerald-100/70"}
                        />

                        <span className="flex-1">{item.label}</span>

                        <ChevronDown
                          size={15}
                          className={`text-emerald-100/50 transition-transform duration-200 ${
                            open ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                    ) : (
                      <Link
                        href={item.href}
                        className={`group relative flex items-center gap-3 overflow-hidden rounded-xl px-3 py-3 text-[13px] font-medium transition-all duration-200 ${
                          active
                            ? "bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-950/30"
                            : "text-emerald-50/80 hover:bg-white/[0.07] hover:text-white"
                        }`}
                      >
                        {active && (
                          <span className="absolute bottom-2 left-0 top-2 w-1 rounded-r-full bg-lime-300" />
                        )}

                        <Icon
                          size={19}
                          strokeWidth={active ? 2.5 : 1.9}
                          className={
                            active
                              ? "text-white"
                              : "text-emerald-100/70 transition group-hover:text-emerald-300"
                          }
                        />

                        <span className="flex-1">{item.label}</span>

                        { "badge" in item && item.badge && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              item.badge === "New"
                                ? "bg-violet-500 text-white"
                                : "bg-emerald-400 text-emerald-950"
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    )}

                    {/* SUBMENU */}
                    {hasChildren && (
                      <div
                        className={`grid transition-all duration-200 ${
                          open
                            ? "grid-rows-[1fr] opacity-100"
                            : "grid-rows-[0fr] opacity-0"
                        }`}
                      >
                        <div className="overflow-hidden">
                          <div className="ml-[22px] mt-1 space-y-1 border-l border-emerald-500/20 pl-4">
                            {item.children!.map((child: any) => (
                              <Link
                                key={child.href}
                                href={child.href}
                                className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs transition ${
                                  isActive(child.href)
                                    ? "bg-emerald-500/15 font-semibold text-emerald-300"
                                    : "text-emerald-100/55 hover:bg-white/[0.05] hover:text-white"
                                }`}
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${
                                  isActive(child.href)
                                    ? "bg-emerald-400"
                                    : "bg-emerald-100/30"
                                }`} />
                                {child.label}
                              </Link>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        {/* SETTINGS */}
        <div>
          <button
            onClick={() => toggleMenu("Settings")}
            className={`mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-3 text-[13px] font-medium transition hover:bg-white/[0.07] ${
              pathname.startsWith("/settings")
                ? "text-emerald-300"
                : "text-emerald-50/80"
            }`}
          >
            <Settings size={19} />
            <span className="flex-1 text-left">Settings</span>
            <ChevronDown
              size={15}
              className={`transition-transform ${
                expanded.includes("Settings") ? "rotate-180" : ""
              }`}
            />
          </button>

          {expanded.includes("Settings") && (
            <div className="ml-[22px] space-y-1 border-l border-emerald-500/20 pl-4">
              {settingsItems.map((item) => {
                const Icon = item.icon;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs transition ${
                      isActive(item.href)
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "text-emerald-100/55 hover:text-white"
                    }`}
                  >
                    <Icon size={15} />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </nav>

      {/* UPGRADE CARD */}
      <div className="shrink-0 px-4 pb-4">
        <div className="relative overflow-hidden rounded-2xl border border-emerald-400/25 bg-gradient-to-br from-emerald-800/90 to-[#004b3c] p-4">
          <div className="absolute -right-5 -top-5 h-24 w-24 rounded-full bg-emerald-400/10 blur-xl" />

          <div className="relative">
            <div className="mb-3 flex items-center justify-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-yellow-400/15 text-yellow-300">
                <Crown size={22} />
              </div>
              <div className="flex-1">
                <p className="text-sm font-bold">Upgrade to Pro</p>
                <p className="text-[10px] text-emerald-200/70">
                  Unlock your business potential
                </p>
              </div>
              <Sparkles size={16} className="text-yellow-300" />
            </div>

            <p className="mb-3 text-[11px] leading-relaxed text-emerald-100/70">
              Get premium tools, advanced analytics and lower shipping rates.
            </p>

            <Link
              href="/upgrade"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 py-2.5 text-xs font-bold text-emerald-950 shadow-lg shadow-emerald-950/20 transition hover:brightness-110"
            >
              Upgrade Now
              <ChevronRight size={15} />
            </Link>
          </div>
        </div>
      </div>

      {/* USER PROFILE */}
      <div className="relative shrink-0 border-t border-white/[0.08] p-4">
        {profileOpen && (
          <div className="absolute bottom-[85px] left-4 right-4 z-50 rounded-xl border border-emerald-700 bg-[#064c40] p-2 shadow-2xl">
            <Link
              href="/profile"
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-xs text-emerald-50 hover:bg-white/10"
            >
              <UserRound size={16} />
              My Profile
            </Link>
            <Link
              href="/settings"
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-xs text-emerald-50 hover:bg-white/10"
            >
              <Settings size={16} />
              Account Settings
            </Link>
            <button
              onClick={() => setProfileOpen(false)}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs text-red-300 hover:bg-red-500/10"
            >
              <LogOut size={16} />
              Sign Out
            </button>
          </div>
        )}

        <button
          onClick={() => setProfileOpen(!profileOpen)}
          className="flex w-full items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.04] p-2.5 text-left transition hover:border-emerald-400/30 hover:bg-white/[0.08]"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-emerald-400/50 bg-gradient-to-br from-orange-200 to-orange-400 text-sm font-bold text-emerald-950">
            SK
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-white">
              Shoaib Khan
            </p>
            <p className="mt-1 text-[10px] text-emerald-200/60">
              Business Owner
            </p>
          </div>

          <ChevronDown
            size={16}
            className={`text-emerald-100/60 transition ${
              profileOpen ? "rotate-180" : ""
            }`}
          />
        </button>
      </div>
    </aside>
  );
}
