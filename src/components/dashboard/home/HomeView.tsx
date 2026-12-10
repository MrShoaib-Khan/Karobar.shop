"use client";

import { useState, useSyncExternalStore } from "react";

import { useHome } from "@/components/analytics/hooks";
import { RangePicker } from "@/components/analytics/RangePicker";
import { Card, ErrorState } from "@/components/ui";
import { useMe } from "@/hooks/useMe";
import type { HomeRange } from "@/services/analytics/home";
import { formatRs } from "@/services/orders/format";

import AIAgent from "../AIAgent";
import { AttentionCard } from "./Attention";
import { HomeStats, QuickActions, RecentOrdersCard, SalesCard, SetupChecklist, TopProductsCard } from "./cards";

const HOME_RANGE_OPTIONS = ["today", "7d", "30d"] as const;
const KEY = "karobar:home-range";
const isHomeRange = (v: unknown): v is HomeRange => typeof v === "string" && (HOME_RANGE_OPTIONS as readonly string[]).includes(v);

const noop = () => () => {};
function useClientValue<T>(read: () => T, server: T): T {
  return useSyncExternalStore(noop, read, () => server);
}

function greetingFor(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function Greeting({ today }: { today?: { orders: number; ordersValue: number } }) {
  const { data } = useMe();
  // The name comes from the client cache; render it after hydration so server and client HTML match.
  const mounted = useClientValue(() => true, false);
  const first = mounted ? data?.user.fullName?.split(/\s+/)[0] : undefined;
  const info = useClientValue(() => {
    const now = new Date();
    const hour = Number(now.toLocaleString("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Karachi" }));
    return `${greetingFor(hour)}|${now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Karachi" })}`;
  }, "Assalam-o-Alaikum|");
  const [hello, date] = info.split("|");
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold text-slate-500">{date || " "}</p>
      <h1 className="mt-0.5 truncate text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
        {hello}
        {first ? `, ${first}` : ""}
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        {today ? (
          today.orders > 0 ? (
            <>
              Today so far: <strong className="font-semibold text-slate-900">{today.orders} order{today.orders === 1 ? "" : "s"}</strong> worth <strong className="font-semibold text-slate-900">{formatRs(today.ordersValue)}</strong>
            </>
          ) : (
            "No orders yet today — your AI agent is on it."
          )
        ) : (
          " "
        )}
      </p>
    </div>
  );
}

/** Dashboard home on real data; a setup checklist for a brand-new seller. */
export default function HomeView() {
  const stored = useClientValue(() => window.localStorage.getItem(KEY), null);
  const [picked, setPicked] = useState<HomeRange | null>(null);
  const range: HomeRange = picked ?? (isHomeRange(stored) ? stored : "7d");
  const { data, isLoading, isError, refetch } = useHome(range);

  const setRange = (r: HomeRange) => {
    setPicked(r);
    window.localStorage.setItem(KEY, r);
  };

  const isNew = data?.isNew;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <Greeting today={data?.today} />
        {!isNew && <RangePicker value={{ range }} onChange={(v) => isHomeRange(v.range) && setRange(v.range)} options={HOME_RANGE_OPTIONS} />}
      </div>

      {isError && !data ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 space-y-4">
            {isNew ? (
              <>
                <SetupChecklist steps={data.setup} />
                {data.attention.length > 0 && <AttentionCard items={data.attention} />}
                <QuickActions />
              </>
            ) : (
              <>
                <AttentionCard items={data?.attention} loading={isLoading} />
                <HomeStats data={data} range={range} loading={isLoading} />
                <SalesCard data={data} range={range} />
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <RecentOrdersCard data={data} />
                  <TopProductsCard data={data} range={range} />
                </div>
              </>
            )}
          </div>
          <div className="min-w-0 space-y-4">
            <AIAgent />
            {!isNew && <QuickActions />}
          </div>
        </div>
      )}
    </div>
  );
}
