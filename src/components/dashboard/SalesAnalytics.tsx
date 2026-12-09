
"use client";

import { useMemo, useState } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

import {
  TrendingUp,
  TrendingDown,
  CalendarDays,
  ArrowUpRight,
  ArrowDownRight,
  Download,
  ChartNoAxesCombined,
  Wallet,
  ShoppingCart,
  Target,
} from "lucide-react";

const chartData = {
  "7D": [
    { date: "Mon", sales: 18000, orders: 12 },
    { date: "Tue", sales: 24000, orders: 18 },
    { date: "Wed", sales: 21000, orders: 15 },
    { date: "Thu", sales: 32000, orders: 24 },
    { date: "Fri", sales: 28000, orders: 20 },
    { date: "Sat", sales: 42000, orders: 31 },
    { date: "Sun", sales: 38000, orders: 27 },
  ],
  "30D": [
    { date: "Oct 1", sales: 35000, orders: 22 },
    { date: "Oct 4", sales: 48000, orders: 31 },
    { date: "Oct 7", sales: 42000, orders: 27 },
    { date: "Oct 10", sales: 65000, orders: 45 },
    { date: "Oct 13", sales: 55000, orders: 38 },
    { date: "Oct 16", sales: 78000, orders: 52 },
    { date: "Oct 19", sales: 68000, orders: 46 },
    { date: "Oct 22", sales: 95000, orders: 65 },
    { date: "Oct 25", sales: 82000, orders: 57 },
    { date: "Oct 28", sales: 115000, orders: 78 },
    { date: "Oct 30", sales: 135000, orders: 91 },
  ],
  "90D": [
    { date: "Aug 1", sales: 42000, orders: 28 },
    { date: "Aug 10", sales: 55000, orders: 37 },
    { date: "Aug 20", sales: 48000, orders: 32 },
    { date: "Aug 30", sales: 72000, orders: 49 },
    { date: "Sep 10", sales: 65000, orders: 44 },
    { date: "Sep 20", sales: 92000, orders: 63 },
    { date: "Sep 30", sales: 85000, orders: 58 },
    { date: "Oct 10", sales: 115000, orders: 78 },
    { date: "Oct 20", sales: 105000, orders: 71 },
    { date: "Oct 30", sales: 145000, orders: 98 },
  ],
  "1Y": [
    { date: "Jan", sales: 45000, orders: 30 },
    { date: "Feb", sales: 52000, orders: 35 },
    { date: "Mar", sales: 48000, orders: 32 },
    { date: "Apr", sales: 68000, orders: 46 },
    { date: "May", sales: 72000, orders: 49 },
    { date: "Jun", sales: 65000, orders: 44 },
    { date: "Jul", sales: 85000, orders: 58 },
    { date: "Aug", sales: 92000, orders: 63 },
    { date: "Sep", sales: 105000, orders: 71 },
    { date: "Oct", sales: 135000, orders: 91 },
    { date: "Nov", sales: 125000, orders: 85 },
    { date: "Dec", sales: 155000, orders: 105 },
  ],
};

type Period = keyof typeof chartData;

const periods: Period[] = ["7D", "30D", "90D", "1Y"];

const formatCurrency = (value: number) =>
  `Rs. ${value.toLocaleString("en-PK")}`;

interface SalesTooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: { value?: number; payload: { orders: number } }[];
}

function CustomTooltip({ active, payload, label }: SalesTooltipProps) {
  if (!active || !payload?.length) return null;

  return (
    <div className="min-w-[160px] rounded-xl border border-slate-100 bg-white p-3 shadow-xl">
      <p className="mb-2 text-xs font-bold text-slate-500">
        {label}
      </p>

      <p className="text-sm font-extrabold text-emerald-700">
        {formatCurrency(payload[0].value ?? 0)}
      </p>

      <p className="mt-1 text-[11px] text-slate-500">
        {payload[0].payload.orders} orders
      </p>
    </div>
  );
}

export default function SalesAnalytics() {
  const [period, setPeriod] = useState<Period>("30D");
  const [showOrders, setShowOrders] = useState(false);

  const data = chartData[period];

  const totalSales = useMemo(
    () => data.reduce((sum, item) => sum + item.sales, 0),
    [data]
  );

  const totalOrders = useMemo(
    () => data.reduce((sum, item) => sum + item.orders, 0),
    [data]
  );

  const averageOrder = totalOrders
    ? Math.round(totalSales / totalOrders)
    : 0;

  const metrics = [
    {
      title: "Total Revenue",
      value: formatCurrency(totalSales),
      growth: "+12.8%",
      icon: Wallet,
      color: "text-emerald-600",
      bg: "bg-emerald-50",
    },
    {
      title: "Total Orders",
      value: totalOrders.toLocaleString("en-PK"),
      growth: "+8.4%",
      icon: ShoppingCart,
      color: "text-blue-600",
      bg: "bg-blue-50",
    },
    {
      title: "Average Order Value",
      value: formatCurrency(averageOrder),
      growth: "+5.2%",
      icon: Target,
      color: "text-violet-600",
      bg: "bg-violet-50",
    },
  ];

  const handleExport = () => {
    const header = "Date,Sales,Orders";
    const rows = data.map(
      (item) => `${item.date},${item.sales},${item.orders}`
    );

    const csv = [header, ...rows].join("\n");
    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `karobar-sales-${period}.csv`;
    link.click();

    URL.revokeObjectURL(url);
  };

  return (
    <section className="overflow-hidden rounded-[22px] border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">

      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4">

        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <ChartNoAxesCombined size={23} />
          </div>

          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-slate-900">
              Sales Analytics
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Monitor your store performance
            </p>
          </div>
        </div>

        <button
          onClick={handleExport}
          className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
        >
          <Download size={15} />
          <span className="hidden sm:inline">Export</span>
        </button>
      </div>

      {/* METRICS */}
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {metrics.map((metric) => {
          const Icon = metric.icon;

          return (
            <div
              key={metric.title}
              className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3.5 transition hover:border-emerald-100 hover:bg-emerald-50/30"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-slate-500">
                  {metric.title}
                </p>

                <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${metric.bg} ${metric.color}`}>
                  <Icon size={17} />
                </div>
              </div>

              <h3 className="mt-3 text-xl font-extrabold tracking-tight text-slate-900">
                {metric.value}
              </h3>

              <div className="mt-2 flex items-center gap-1 text-[10px] font-bold text-emerald-600">
                <ArrowUpRight size={13} />
                {metric.growth}
                <span className="font-normal text-slate-400">
                  vs previous period
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* CHART HEADER */}
      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">

        <div>
          <h3 className="text-sm font-bold text-slate-800">
            Revenue Overview
          </h3>
          <div className="mt-1 flex items-center gap-2">
            <span className="text-2xl font-extrabold text-slate-900">
              {formatCurrency(totalSales)}
            </span>
            <span className="flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-600">
              <TrendingUp size={12} />
              12.8%
            </span>
          </div>
        </div>

        {/* PERIOD FILTER */}
        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
          {periods.map((item) => (
            <button
              key={item}
              onClick={() => setPeriod(item)}
              className={`rounded-lg px-3 py-2 text-[11px] font-bold transition-all ${
                period === item
                  ? "bg-white text-emerald-700 shadow-sm"
                  : "text-slate-500 hover:text-slate-900"
              }`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      {/* CHART LEGEND */}
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
          <span className="text-[11px] font-medium text-slate-600">
            Revenue
          </span>
        </div>

        <button
          onClick={() => setShowOrders(!showOrders)}
          className="flex items-center gap-2"
        >
          <span className={`h-2.5 w-2.5 rounded-full ${
            showOrders ? "bg-blue-500" : "border border-slate-300 bg-white"
          }`} />
          <span className="text-[11px] font-medium text-slate-600">
            Orders {showOrders ? "(Visible)" : "(Hidden)"}
          </span>
        </button>
      </div>

      {/* CHART */}
      <div className="mt-4 h-[260px] w-full sm:h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data}
            margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
          >
            <defs>
              <linearGradient
                id="revenueGradient"
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop
                  offset="0%"
                  stopColor="#10b981"
                  stopOpacity={0.25}
                />
                <stop
                  offset="95%"
                  stopColor="#10b981"
                  stopOpacity={0.01}
                />
              </linearGradient>

              <linearGradient
                id="ordersGradient"
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop
                  offset="0%"
                  stopColor="#3b82f6"
                  stopOpacity={0.15}
                />
                <stop
                  offset="100%"
                  stopColor="#3b82f6"
                  stopOpacity={0}
                />
              </linearGradient>
            </defs>

            <CartesianGrid
              stroke="#e9eef4"
              strokeDasharray="4 5"
              vertical={false}
            />

            <XAxis
              dataKey="date"
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#94a3b8", fontSize: 10 }}
              dy={10}
              interval="preserveStartEnd"
            />

            <YAxis
              yAxisId="revenue"
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#94a3b8", fontSize: 10 }}
              tickFormatter={(value) =>
                value >= 1000
                  ? `${value / 1000}k`
                  : value
              }
              width={42}
            />

            {showOrders && (
              <YAxis
                yAxisId="orders"
                orientation="right"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#3b82f6", fontSize: 10 }}
                width={30}
              />
            )}

            <Tooltip
              content={<CustomTooltip />}
              cursor={{
                stroke: "#10b981",
                strokeDasharray: "4 4",
              }}
            />

            <Area
              yAxisId="revenue"
              type="monotone"
              dataKey="sales"
              stroke="#059669"
              strokeWidth={2.5}
              fill="url(#revenueGradient)"
              activeDot={{
                r: 5,
                stroke: "#fff",
                strokeWidth: 2,
                fill: "#059669",
              }}
              animationDuration={700}
            />

            {showOrders && (
              <Area
                yAxisId="orders"
                type="monotone"
                dataKey="orders"
                stroke="#3b82f6"
                strokeWidth={2}
                strokeDasharray="5 4"
                fill="url(#ordersGradient)"
                activeDot={{ r: 4 }}
                animationDuration={700}
              />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* FOOTER */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <CalendarDays size={15} />
          <span>Showing data for {period}</span>
        </div>

        <div className="flex items-center gap-1 text-xs font-semibold text-emerald-600">
          <TrendingUp size={15} />
          Business performance
        </div>
      </div>

    </section>
  );
}
