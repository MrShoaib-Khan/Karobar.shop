import {
  ArrowUpRight,
  Bell,
  Bot,
  ChartNoAxesCombined,
  Inbox,
  LayoutDashboard,
  Menu,
  MessageCircle,
  Package,
  RotateCcw,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { FaInstagram, FaWhatsapp } from "react-icons/fa";

import { cn } from "@/lib/cn";

import { SectionHeading } from "./SectionHeading";

const NAV: { title: string; items: { icon: LucideIcon; label: string; active?: boolean; count?: number; badge?: string }[] }[] = [
  {
    title: "Main menu",
    items: [
      { icon: LayoutDashboard, label: "Dashboard", active: true },
      { icon: Package, label: "Products" },
      { icon: ShoppingCart, label: "Orders" },
      { icon: Users, label: "Customers" },
    ],
  },
  {
    title: "Communication",
    items: [
      { icon: Inbox, label: "Inbox", count: 2 },
      { icon: MessageCircle, label: "Social Channels" },
      { icon: Bot, label: "AI Agent", badge: "New" },
    ],
  },
  {
    title: "Business",
    items: [
      { icon: Truck, label: "Shipping" },
      { icon: Wallet, label: "Payments" },
      { icon: RotateCcw, label: "Returns" },
      { icon: ChartNoAxesCombined, label: "Reports" },
      { icon: Settings, label: "Settings" },
    ],
  },
];

const STATS = [
  { label: "Sales this month", value: "Rs 184,500", delta: "12%", icon: ShoppingCart, tone: "bg-emerald-100 text-emerald-600" },
  { label: "Orders", value: "126", delta: "8%", icon: ShoppingBag, tone: "bg-blue-100 text-blue-600" },
  { label: "Chats the AI handled", value: "342", delta: "21%", icon: Bot, tone: "bg-violet-100 text-violet-600" },
  { label: "COD with couriers", value: "Rs 38,200", icon: Wallet, tone: "bg-amber-100 text-amber-600" },
];

const ORDERS = [
  { no: "KRB-1024", who: "Sana M.", channel: "whatsapp", total: "Rs 4,249", status: "Pending", tone: "bg-amber-50 text-amber-800 ring-amber-200", dot: "bg-amber-500" },
  { no: "KRB-1023", who: "Hira K.", channel: "instagram", total: "Rs 2,950", status: "Confirmed", tone: "bg-blue-50 text-blue-700 ring-blue-200", dot: "bg-blue-500" },
  { no: "KRB-1022", who: "Ali R.", channel: "whatsapp", total: "Rs 6,400", status: "Shipped", tone: "bg-teal-50 text-teal-700 ring-teal-200", dot: "bg-teal-500" },
  { no: "KRB-1021", who: "Maryam S.", channel: "instagram", total: "Rs 3,999", status: "Delivered", tone: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500" },
] as const;

function Sidebar() {
  return (
    <div className="hidden w-[210px] shrink-0 flex-col bg-gradient-to-b from-[#003d35] via-sidebar to-sidebar-dark text-white lg:flex">
      <div className="flex h-14 items-center gap-2.5 border-b border-white/[0.08] px-4">
        <span className="relative flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600">
          <ShoppingBag size={17} strokeWidth={2.2} />
          <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#003d35] bg-lime-300" />
        </span>
        <span className="text-sm font-extrabold tracking-tight">
          Karobar<span className="text-emerald-400">.shop</span>
        </span>
      </div>
      <div className="flex-1 space-y-3 px-2.5 py-3">
        {NAV.map((group) => (
          <div key={group.title}>
            <p className="px-2 pb-1 text-[9px] font-bold uppercase tracking-[0.14em] text-emerald-200/50">{group.title}</p>
            <ul className="space-y-0.5">
              {group.items.map(({ icon: Icon, label, active, count, badge }) => (
                <li key={label} className={cn("flex h-8 items-center gap-2.5 rounded-lg px-2 text-[12px] font-medium", active ? "bg-emerald-500 text-white shadow-sm" : "text-emerald-50/80")}>
                  <Icon size={15} />
                  <span className="flex-1">{label}</span>
                  {count ? <span className="rounded-full bg-emerald-400/90 px-1.5 text-[10px] font-bold text-emerald-950">{count}</span> : null}
                  {badge ? <span className="rounded-full bg-violet-500 px-1.5 text-[9px] font-bold">{badge}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

function Main() {
  return (
    <div className="min-w-0 flex-1 bg-surface">
      <div className="flex h-14 items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 lg:hidden">
            <Menu size={18} />
          </span>
          <p className="truncate text-[12px] text-slate-400">
            <span className="hidden sm:inline">Ayesha&apos;s Boutique&nbsp;/&nbsp;</span>
            <span className="font-semibold text-slate-800">Dashboard</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="relative flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-slate-600">
            <Bell size={15} />
            <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-red-500" />
          </span>
          <span className="flex items-center gap-2 rounded-full border border-slate-200 py-0.5 pl-0.5 pr-2 sm:pr-3">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-orange-300 to-orange-500 text-[10px] font-bold text-white">AK</span>
            <span className="hidden text-[11px] font-semibold text-slate-800 sm:block">Ayesha Khan</span>
          </span>
        </div>
      </div>

      <div className="space-y-3 p-3 sm:p-4">
        <div className="rounded-2xl border border-emerald-100 bg-gradient-to-r from-emerald-100/80 via-emerald-50 to-white p-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-700">Business dashboard</p>
          <p className="mt-1 text-lg font-extrabold text-slate-950 sm:text-xl">Welcome back, Ayesha!</p>
          <p className="mt-0.5 text-[12px] text-slate-600">3 orders to confirm · 2 chats need you</p>
          <div className="mt-3 flex gap-2">
            <span className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white">Manage products</span>
            <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700">See reports</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
          {STATS.map(({ label, value, delta, icon: Icon, tone }) => (
            <div key={label} className="rounded-xl border border-slate-200 bg-white p-3 shadow-card">
              <div className="flex items-start justify-between">
                <span className={cn("flex h-8 w-8 items-center justify-center rounded-lg", tone)}>
                  <Icon size={16} />
                </span>
                {delta && (
                  <span className="flex items-center text-[10px] font-bold text-emerald-600">
                    <ArrowUpRight size={11} />
                    {delta}
                  </span>
                )}
              </div>
              <p className="mt-2 text-[11px] text-slate-500">{label}</p>
              <p className="text-[15px] font-extrabold text-slate-900 sm:text-base">{value}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-3 xl:grid-cols-[1.6fr_1fr]">
          <div className="rounded-xl border border-slate-200 bg-white shadow-card">
            <p className="border-b border-slate-100 px-3 py-2.5 text-[13px] font-bold text-slate-900">Recent orders</p>
            <ul className="divide-y divide-slate-100">
              {ORDERS.map((o) => (
                <li key={o.no} className="flex items-center gap-2.5 px-3 py-2">
                  <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white", o.channel === "whatsapp" ? "bg-[#25d366]" : "bg-gradient-to-br from-amber-400 via-pink-500 to-violet-600")}>
                    {o.channel === "whatsapp" ? <FaWhatsapp size={14} /> : <FaInstagram size={14} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12px] font-semibold text-slate-900">{o.no}</span>
                    <span className="block truncate text-[11px] text-slate-500">{o.who}</span>
                  </span>
                  <span className="hidden text-[12px] font-semibold text-slate-900 sm:block">{o.total}</span>
                  <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset", o.tone)}>
                    <span className={cn("h-1.5 w-1.5 rounded-full", o.dot)} />
                    {o.status}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="hidden rounded-xl border border-slate-200 bg-white shadow-card xl:block">
            <p className="border-b border-slate-100 px-3 py-2.5 text-[13px] font-bold text-slate-900">Needs your attention</p>
            <ul className="space-y-2 p-3 text-[11px]">
              <li className="rounded-lg bg-amber-50 px-2.5 py-2 text-amber-900">
                <b>Chikankari Kurta</b> — only 3 left
              </li>
              <li className="rounded-lg bg-violet-50 px-2.5 py-2 text-violet-900">
                <b>2 chats</b> handed over to you
              </li>
              <li className="rounded-lg bg-red-50 px-2.5 py-2 text-red-900">
                <b>Rs 7,000 COD</b> late from Leopards
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DashboardPreview() {
  return (
    <section id="dashboard" className="scroll-mt-20 bg-white py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading eyebrow="Your dashboard" title="Your whole business on one screen" text="Orders to confirm, chats that need you, stock running low and COD still with couriers — on your phone or laptop." />
        <figure className="mt-10">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10 sm:rounded-3xl" aria-hidden="true">
            <div className="flex h-7 items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-3">
              <span className="h-2.5 w-2.5 rounded-full bg-red-300" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-300" />
              <span className="ml-2 truncate text-[10px] text-slate-400">karobar.shop/dashboard</span>
            </div>
            <div className="flex">
              <Sidebar />
              <Main />
            </div>
          </div>
          <figcaption className="mt-3 text-center text-xs text-slate-500">The seller dashboard, with example data.</figcaption>
        </figure>
      </div>
    </section>
  );
}
