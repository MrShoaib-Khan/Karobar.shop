/** Date ranges in Pakistan time (UTC+5 all year, no daylight saving). */
import { pkToday } from "@/services/orders/format";

export const PERIODS = ["today", "yesterday", "this_week", "last_7_days", "this_month", "last_30_days"] as const;
export type Period = (typeof PERIODS)[number];

export const PERIOD_LABELS: Record<Period, string> = {
  today: "Today",
  yesterday: "Yesterday",
  this_week: "This week",
  last_7_days: "Last 7 days",
  this_month: "This month",
  last_30_days: "Last 30 days",
};

const DAY = 24 * 60 * 60 * 1000;
const pkMidnight = (ymd: string) => new Date(`${ymd}T00:00:00+05:00`);

/** `{ from, to }` (to is exclusive) for a period ending now. */
export function periodRange(period: Period, now = new Date()): { from: Date; to: Date; label: string } {
  const today = pkMidnight(pkToday(now));
  const label = PERIOD_LABELS[period];
  switch (period) {
    case "today":
      return { from: today, to: now, label };
    case "yesterday":
      return { from: new Date(today.getTime() - DAY), to: today, label };
    case "this_week": {
      const weekday = (new Date(today.getTime() + 5 * 60 * 60 * 1000).getUTCDay() + 6) % 7; // Mon = 0
      return { from: new Date(today.getTime() - weekday * DAY), to: now, label };
    }
    case "last_7_days":
      return { from: new Date(today.getTime() - 6 * DAY), to: now, label };
    case "this_month":
      return { from: pkMidnight(`${pkToday(now).slice(0, 7)}-01`), to: now, label };
    case "last_30_days":
      return { from: new Date(today.getTime() - 29 * DAY), to: now, label };
  }
}
