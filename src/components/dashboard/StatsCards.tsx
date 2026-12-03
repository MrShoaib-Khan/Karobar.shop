
"use client";

import {
  ShoppingCart,
  ShoppingBag,
  Users,
  Wallet,
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
} from "lucide-react";

const stats = [
  {
    title: "Total Sales",
    value: "Rs. 245,000",
    growth: "12.5%",
    positive: true,
    description: "Compared to last month",
    icon: ShoppingCart,
    color: "emerald",
    iconBg: "bg-emerald-100",
    iconColor: "text-emerald-600",
    gradient: "from-emerald-50 via-white to-emerald-100/70",
    chart: "M0 42 L25 32 L48 38 L75 23 L100 28 L125 15 L150 24 L175 12 L200 20 L225 8 L250 15 L275 5 L300 13",
  },
  {
    title: "Total Orders",
    value: "1,284",
    growth: "18.2%",
    positive: true,
    description: "Compared to last month",
    icon: ShoppingBag,
    color: "blue",
    iconBg: "bg-blue-100",
    iconColor: "text-blue-600",
    gradient: "from-blue-50 via-white to-blue-100/70",
    chart: "M0 40 L25 30 L50 35 L75 22 L100 27 L125 16 L150 24 L175 12 L200 20 L225 8 L250 17 L275 6 L300 12",
  },
  {
    title: "Customers",
    value: "856",
    growth: "14.7%",
    positive: true,
    description: "Compared to last month",
    icon: Users,
    color: "purple",
    iconBg: "bg-purple-100",
    iconColor: "text-purple-600",
    gradient: "from-purple-50 via-white to-purple-100/70",
    chart: "M0 40 L25 35 L50 25 L75 33 L100 20 L125 25 L150 15 L175 22 L200 10 L225 18 L250 7 L275 15 L300 5",
  },
  {
    title: "Net Profit",
    value: "Rs. 85,000",
    growth: "20.1%",
    positive: true,
    description: "Compared to last month",
    icon: Wallet,
    color: "orange",
    iconBg: "bg-orange-100",
    iconColor: "text-orange-600",
    gradient: "from-orange-50 via-white to-orange-100/70",
    chart: "M0 42 L25 35 L50 30 L75 37 L100 23 L125 15 L150 24 L175 16 L200 22 L225 9 L250 17 L275 5 L300 12",
  },
];

const chartColors: Record<string, string> = {
  emerald: "#10b981",
  blue: "#3b82f6",
  purple: "#a855f7",
  orange: "#f97316",
};

function MiniChart({
  color,
  path,
}: {
  color: string;
  path: string;
}) {
  const fillId = `gradient-${color}`;

  return (
    <svg
      viewBox="0 0 300 55"
      className="absolute bottom-0 left-0 h-[48px] w-full overflow-visible"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0.01" />
        </linearGradient>
      </defs>

      <path
        d={`${path} L300 55 L0 55 Z`}
        fill={`url(#${fillId})`}
      />

      <path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export default function StatsCards() {
  return (
    <section
      aria-label="Business statistics"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {stats.map((stat) => {
        const Icon = stat.icon;
        const TrendIcon = stat.positive
          ? TrendingUp
          : TrendingDown;

        return (
          <article
            key={stat.title}
            className={`group relative min-h-[142px] overflow-hidden rounded-[20px] border border-white bg-gradient-to-br ${stat.gradient} p-4 shadow-[0_4px_15px_rgba(15,23,42,0.04)] transition-all duration-300 hover:-translate-y-1 hover:shadow-lg`}
          >
            {/* Decorative background */}
            <div className="absolute -right-5 -top-7 h-24 w-24 rounded-full bg-white/40 transition-transform duration-500 group-hover:scale-125" />

            {/* Card content */}
            <div className="relative z-10 flex items-start justify-between gap-2">

              {/* Icon */}
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className={`flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-[18px] ${stat.iconBg} ${stat.iconColor} shadow-sm transition-transform duration-300 group-hover:scale-110`}
                >
                  <Icon size={30} strokeWidth={2.3} />
                </div>

                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-slate-600">
                    {stat.title}
                  </p>

                  <h3 className="mt-1 whitespace-nowrap text-[19px] font-extrabold tracking-tight text-slate-900 sm:text-[20px]">
                    {stat.value}
                  </h3>
                </div>
              </div>

              {/* Growth */}
              <div className="relative z-10 flex shrink-0 flex-col items-end gap-1">
                <span
                  className={`flex items-center gap-1 text-xs font-bold ${
                    stat.positive
                      ? "text-emerald-600"
                      : "text-red-500"
                  }`}
                >
                  <TrendIcon size={14} />
                  {stat.growth}
                </span>

                <span className="text-[9px] font-medium text-slate-400">
                  This month
                </span>
              </div>
            </div>

            {/* Chart */}
            <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-[48px] opacity-90 transition-opacity group-hover:opacity-100">
              <MiniChart
                color={chartColors[stat.color]}
                path={stat.chart}
              />
            </div>

            {/* Bottom subtle accent */}
            <div
              className="absolute bottom-0 left-0 h-[2px] w-0 transition-all duration-500 group-hover:w-full"
              style={{
                backgroundColor: chartColors[stat.color],
              }}
            />
          </article>
        );
      })}
    </section>
  );
}
