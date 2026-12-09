
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  Megaphone,
  BarChart3,
  Settings,
  Search,
  Bell,
  ArrowUpRight,
  ArrowDownRight,
  Check,
  MoreHorizontal,
  CalendarDays,
  TrendingUp,
  Store,
  Sparkles,
} from "lucide-react";

const sidebarLinks = [
  { name: "Dashboard", icon: LayoutDashboard, active: true },
  { name: "Products", icon: Package },
  { name: "Orders", icon: ShoppingCart, badge: "24" },
  { name: "Customers", icon: Users },
  { name: "Marketing", icon: Megaphone },
  { name: "Reports", icon: BarChart3 },
  { name: "Settings", icon: Settings },
];

const stats = [
  {
    title: "Total Sales",
    value: "Rs.245,000",
    growth: "12.5%",
    icon: ShoppingCart,
    color: "bg-emerald-100 text-emerald-600",
  },
  {
    title: "Total Orders",
    value: "1,284",
    growth: "18.2%",
    icon: Package,
    color: "bg-blue-100 text-blue-600",
  },
  {
    title: "Customers",
    value: "856",
    growth: "14.7%",
    icon: Users,
    color: "bg-orange-100 text-orange-600",
  },
];

const chartData = [
  { month: "Jan", height: 35 },
  { month: "Feb", height: 48 },
  { month: "Mar", height: 40 },
  { month: "Apr", height: 58 },
  { month: "May", height: 48 },
  { month: "Jun", height: 70 },
  { month: "Jul", height: 55 },
  { month: "Aug", height: 82 },
  { month: "Sep", height: 65 },
  { month: "Oct", height: 90 },
  { month: "Nov", height: 73 },
  { month: "Dec", height: 100 },
];

function DashboardSidebar() {
  return (
    <aside className="hidden w-[175px] shrink-0 flex-col bg-gradient-to-b from-[#087c52] to-[#00543b] p-4 text-white sm:flex">

      <div className="mb-9 flex items-center gap-2">
        <Store size={20} />
        <span className="text-sm font-extrabold">
          Karobar.shop
        </span>
      </div>

      <p className="mb-3 px-2 text-[9px] font-bold uppercase tracking-widest text-green-200">
        Menu
      </p>

      <nav className="space-y-2">
        {sidebarLinks.map((link) => {
          const Icon = link.icon;

          return (
            <a
              key={link.name}
              href="#"
              className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-[10px] font-semibold transition ${
                link.active
                  ? "bg-green-400 text-white shadow-md"
                  : "text-green-50 hover:bg-white/10"
              }`}
            >
              <Icon size={14} />
              <span className="flex-1">{link.name}</span>

              {link.badge && (
                <span className="rounded bg-green-300 px-1.5 py-0.5 text-[8px] text-green-950">
                  {link.badge}
                </span>
              )}
            </a>
          );
        })}
      </nav>

      <div className="mt-auto rounded-xl bg-white/10 p-3">
        <Sparkles size={19} className="mb-2 text-green-200" />
        <p className="text-[10px] font-bold">
          Upgrade Business
        </p>
        <p className="mt-1 text-[8px] leading-4 text-green-100">
          Unlock more features and grow faster.
        </p>
        <button className="mt-3 w-full rounded-lg bg-white py-2 text-[9px] font-bold text-green-800">
          Explore Plans
        </button>
      </div>
    </aside>
  );
}

function StatCard({
  stat,
}: {
  stat: (typeof stats)[number];
}) {
  const Icon = stat.icon;

  return (
    <div className="rounded-xl border border-slate-100 bg-white p-3 shadow-sm transition hover:-translate-y-1 hover:shadow-md sm:p-4">
      <div className="flex items-center justify-between">
        <div className={`rounded-lg p-2 ${stat.color}`}>
          <Icon size={17} />
        </div>
        <MoreHorizontal size={17} className="text-slate-400" />
      </div>

      <p className="mt-3 text-[9px] font-medium text-slate-500 sm:text-[10px]">
        {stat.title}
      </p>

      <h3 className="mt-1 text-sm font-extrabold text-slate-900 sm:text-lg">
        {stat.value}
      </h3>

      <p className="mt-2 flex items-center gap-1 text-[9px] font-bold text-green-600">
        <ArrowUpRight size={13} />
        {stat.growth}
        <span className="font-normal text-slate-400">
          vs last month
        </span>
      </p>
    </div>
  );
}

function SalesChart() {
  return (
    <div className="rounded-xl border border-slate-100 bg-white p-3 shadow-sm sm:p-4">

      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-extrabold text-slate-900 sm:text-sm">
            Sales Overview
          </h3>
          <p className="mt-1 text-[9px] text-slate-400">
            Your business performance
          </p>
        </div>

        <button className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[9px] font-semibold text-slate-600">
          <CalendarDays size={12} />
          This Year
        </button>
      </div>

      <div className="flex h-[145px] gap-2">

        {/* Y-axis */}
        <div className="flex flex-col justify-between pb-5 text-[8px] text-slate-400">
          <span>9,000</span>
          <span>6,000</span>
          <span>3,000</span>
          <span>0</span>
        </div>

        {/* Bars */}
        <div className="relative flex flex-1 items-end justify-between gap-1 border-b border-slate-200 pb-5">

          <div className="pointer-events-none absolute inset-0 bottom-5 flex flex-col justify-between">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="w-full border-t border-dashed border-slate-100"
              />
            ))}
          </div>

          {chartData.map((item) => (
            <div
              key={item.month}
              className="relative z-10 flex h-full flex-1 flex-col justify-end"
            >
              <div
                style={{ height: `${item.height}%` }}
                className="w-full rounded-t-md bg-gradient-to-t from-emerald-500 to-green-300 transition-all duration-300 hover:from-green-700"
              />

              <span className="absolute -bottom-5 left-1/2 -translate-x-1/2 text-[7px] text-slate-400">
                {item.month}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function DashboardPreview() {
  return (
    <div className="overflow-hidden rounded-2xl border border-emerald-100 bg-white shadow-[0_20px_50px_rgba(0,80,50,0.12)]">

      <div className="flex min-h-[410px]">

        {/* Sidebar */}
        <DashboardSidebar />

        {/* Main Dashboard */}
        <div className="min-w-0 flex-1 bg-[#f8fafc] p-3 sm:p-5">

          {/* Topbar */}
          <div className="mb-6 flex items-center justify-between gap-2">
            <div className="flex w-[48%] items-center gap-2 rounded-full bg-white px-3 py-2 shadow-sm">
              <Search size={13} className="text-slate-400" />
              <span className="truncate text-[9px] text-slate-400">
                Search anything...
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button className="rounded-full bg-white p-2 text-slate-500 shadow-sm">
                <Bell size={14} />
              </button>

              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-[10px] font-bold text-green-800">
                SA
              </div>
            </div>
          </div>

          {/* Welcome */}
          <div className="mb-5">
            <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">
              Welcome back, Business Owner!
            </h2>
            <p className="mt-1 text-[9px] text-slate-500">
              Here&apos;s your business overview
            </p>
          </div>

          {/* Stats */}
          <div className="mb-4 grid grid-cols-3 gap-2">
            {stats.map((stat) => (
              <StatCard key={stat.title} stat={stat} />
            ))}
          </div>

          {/* Chart */}
          <SalesChart />

          {/* Recent orders */}
          <div className="mt-4 rounded-xl border border-slate-100 bg-white p-3">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[10px] font-extrabold text-slate-800">
                Recent Orders
              </h3>
              <a href="#orders" className="text-[9px] font-bold text-green-600">
                View All
              </a>
            </div>

            <div className="grid grid-cols-3 gap-2 text-[8px] text-slate-500">
              <span>Customer</span>
              <span>Amount</span>
              <span>Status</span>
            </div>

            <div className="mt-2 grid grid-cols-3 items-center gap-2 border-t border-slate-100 pt-2 text-[8px]">
              <span className="font-semibold text-slate-700">Ali Ahmed</span>
              <span className="text-slate-600">Rs. 2,500</span>
              <span className="w-fit rounded-full bg-green-100 px-2 py-1 font-bold text-green-700">
                Completed
              </span>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}

export default function DashboardSection() {
  return (
    <section
      id="about"
      className="relative overflow-hidden bg-gradient-to-b from-[#f4fff9] to-white px-5 py-20 sm:px-8 lg:py-28"
    >
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 items-center gap-12 lg:grid-cols-[1.3fr_0.8fr] lg:gap-16">

        {/* Dashboard */}
        <div className="relative">
          <div className="absolute -left-10 -top-10 h-48 w-48 rounded-full bg-green-100/60 blur-3xl" />
          <div className="relative z-10">
            <DashboardPreview />
          </div>

          {/* Floating badge */}
          <div className="absolute -bottom-5 -left-3 z-20 flex items-center gap-3 rounded-xl border border-green-100 bg-white p-3 shadow-lg sm:-left-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-green-100 text-green-700">
              <TrendingUp size={22} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-800">
                Business Growing!
              </p>
              <p className="text-[9px] text-green-600">
                Sales increased by 12.5%
              </p>
            </div>
          </div>
        </div>

        {/* Business Overview */}
        <div className="relative">

          <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-green-50 px-4 py-2 text-[11px] font-bold text-green-700">
            <Sparkles size={15} />
            Why Karobar.shop?
          </div>

          <h2 className="text-3xl font-extrabold leading-tight tracking-tight text-slate-950 sm:text-4xl">
            A Complete Business
            <br />
            Management{" "}
            <span className="text-green-600">Solution</span>
          </h2>

          <p className="mt-5 text-sm leading-7 text-slate-600">
            Whether you&apos;re a home-based seller, Instagram shop or
            WhatsApp retailer — Karobar.shop gives you the tools
            to grow faster, work smarter and sell more.
          </p>

          {/* Checklist */}
          <div className="mt-7 space-y-4">
            {[
              "Easy to Use Dashboard",
              "AI-Powered Customer Support",
              "Multi-Channel Selling",
              "Best Shipping Rates in Pakistan",
            ].map((item) => (
              <div
                key={item}
                className="flex items-center gap-3 text-sm font-semibold text-slate-800"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-green-600 text-white">
                  <Check size={14} strokeWidth={3} />
                </span>
                {item}
              </div>
            ))}
          </div>

          {/* CTA */}
          <a
            href="#signup"
            className="mt-8 inline-flex items-center gap-3 rounded-full bg-gradient-to-r from-green-700 to-green-500 px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-green-600/20 transition hover:-translate-y-1 hover:shadow-green-600/30"
          >
            Get Started Free
            <ArrowUpRight size={18} />
          </a>

          {/* Decorative illustration */}
          <div className="pointer-events-none absolute -bottom-16 -right-5 hidden text-8xl text-green-100 lg:block">
            🕌
          </div>
        </div>

      </div>
    </section>
  );
}
