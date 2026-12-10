/**
 * Report date ranges in Pakistan time (Asia/Karachi is UTC+5 all year, no daylight saving).
 * Pure and client-safe: the Reports page uses the same labels and bucket keys as the API.
 *
 * Every range is `[from, to)` (to exclusive). Ranges that end today stop at `now`, and the
 * comparison period covers the same elapsed time just before (today 00:00→now vs yesterday
 * 00:00→same time; this month to date vs last month to the same day).
 */
export const RANGE_KEYS = ["today", "7d", "30d", "90d", "month", "custom"] as const;
export type RangeKey = (typeof RANGE_KEYS)[number];

export const RANGE_LABELS: Record<RangeKey, string> = {
  today: "Today",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  month: "This month",
  custom: "Custom",
};

export type Granularity = "hour" | "day" | "week";

export interface Period {
  from: Date;
  to: Date;
  /** First and last PK calendar day covered (inclusive), YYYY-MM-DD. */
  fromDay: string;
  toDay: string;
  label: string;
}

export interface ResolvedRange extends Period {
  key: RangeKey;
  granularity: Granularity;
  /** Bucket keys of the current period, in order (see `bucketKeyExpr`). */
  buckets: string[];
  previous: Period & { buckets: string[] };
}

export const PK_TZ = "Asia/Karachi";
const PK_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
export const MAX_CUSTOM_DAYS = 366;

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD of an instant in Pakistan time. */
export function pkDay(d: Date): string {
  return new Date(d.getTime() + PK_OFFSET_MS).toISOString().slice(0, 10);
}

/** 00:00 Pakistan time of a YYYY-MM-DD day. */
export function pkMidnight(ymd: string): Date {
  return new Date(`${ymd}T00:00:00+05:00`);
}

export function addDays(ymd: string, n: number): string {
  return new Date(Date.parse(`${ymd}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

export function isValidDay(ymd: unknown): ymd is string {
  return typeof ymd === "string" && YMD.test(ymd) && !Number.isNaN(Date.parse(`${ymd}T00:00:00Z`)) && new Date(`${ymd}T00:00:00Z`).toISOString().startsWith(ymd);
}

function daysBetween(fromDay: string, toDay: string): number {
  return Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / DAY) + 1;
}

/** Monday of the PK week containing `ymd`. */
function weekStart(ymd: string): string {
  const weekday = (new Date(`${ymd}T00:00:00Z`).getUTCDay() + 6) % 7; // Mon = 0
  return addDays(ymd, -weekday);
}

/** Last instant covered → its PK day (to is exclusive). */
const lastDay = (to: Date) => pkDay(new Date(to.getTime() - 1));

function bucketsFor(granularity: Granularity, from: Date, to: Date): string[] {
  const out: string[] = [];
  if (granularity === "hour") {
    const day = pkDay(from);
    for (let h = 0; h < 24; h++) out.push(`${day}T${String(h).padStart(2, "0")}`);
    return out;
  }
  const first = pkDay(from);
  const last = lastDay(to);
  if (granularity === "day") {
    for (let d = first; d <= last; d = addDays(d, 1)) out.push(d);
    return out;
  }
  for (let d = weekStart(first); d <= last; d = addDays(d, 7)) out.push(d);
  return out;
}

function shortDate(ymd: string): string {
  return new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

function periodLabel(fromDay: string, toDay: string): string {
  return fromDay === toDay ? shortDate(fromDay) : `${shortDate(fromDay)} – ${shortDate(toDay)}`;
}

function period(from: Date, to: Date, label?: string): Period {
  const fromDay = pkDay(from);
  const toDay = lastDay(to);
  return { from, to, fromDay, toDay, label: label ?? periodLabel(fromDay, toDay) };
}

export interface RangeInput {
  range?: RangeKey | string | null;
  from?: string | null;
  to?: string | null;
}

/**
 * Resolves `{ range, from?, to? }` (custom needs from/to as YYYY-MM-DD) into the current and
 * previous periods plus chart buckets. Unknown keys fall back to 30 days.
 */
export function resolveRange(input: RangeInput = {}, now = new Date()): ResolvedRange {
  const key: RangeKey = (RANGE_KEYS as readonly string[]).includes(input.range ?? "") ? (input.range as RangeKey) : "30d";
  const today = pkDay(now);
  const todayStart = pkMidnight(today);

  let cur: Period;
  let prev: Period;
  let granularity: Granularity = "day";

  const rolling = (days: number, label: string) => {
    const from = pkMidnight(addDays(today, -(days - 1)));
    cur = period(from, now, label);
    prev = period(new Date(from.getTime() - days * DAY), new Date(now.getTime() - days * DAY));
  };

  switch (key) {
    case "today":
      granularity = "hour";
      cur = period(todayStart, now, "Today");
      prev = period(new Date(todayStart.getTime() - DAY), new Date(now.getTime() - DAY), "Yesterday");
      break;
    case "7d":
      rolling(7, RANGE_LABELS["7d"]);
      break;
    case "90d":
      rolling(90, RANGE_LABELS["90d"]);
      granularity = "week";
      break;
    case "month": {
      const from = pkMidnight(`${today.slice(0, 7)}-01`);
      const [y, m] = today.split("-").map(Number);
      const prevFrom = pkMidnight(`${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, "0")}-01`);
      const prevTo = new Date(Math.min(prevFrom.getTime() + (now.getTime() - from.getTime()), from.getTime()));
      cur = period(from, now, RANGE_LABELS.month);
      prev = period(prevFrom, prevTo);
      break;
    }
    case "custom": {
      let fromDay = isValidDay(input.from) ? input.from : addDays(today, -29);
      let toDay = isValidDay(input.to) ? input.to : today;
      if (toDay > today) toDay = today;
      if (fromDay > toDay) [fromDay, toDay] = [toDay, fromDay];
      if (daysBetween(fromDay, toDay) > MAX_CUSTOM_DAYS) fromDay = addDays(toDay, -(MAX_CUSTOM_DAYS - 1));
      const days = daysBetween(fromDay, toDay);
      const from = pkMidnight(fromDay);
      const to = toDay === today ? now : pkMidnight(addDays(toDay, 1));
      cur = period(from, to);
      prev = period(new Date(from.getTime() - days * DAY), new Date(to.getTime() - days * DAY));
      if (days === 1) granularity = "hour";
      else if (days > 31) granularity = "week";
      break;
    }
    default:
      rolling(30, RANGE_LABELS["30d"]);
  }

  return {
    key,
    ...cur!,
    granularity,
    buckets: bucketsFor(granularity, cur!.from, cur!.to),
    previous: { ...prev!, buckets: bucketsFor(granularity, prev!.from, prev!.to) },
  };
}

/** Mongo expression giving a date's bucket key in Pakistan time (matches `buckets`). */
export function bucketKeyExpr(granularity: Granularity, field: string): Record<string, unknown> {
  const date = `$${field}`;
  if (granularity === "hour") return { $dateToString: { format: "%Y-%m-%dT%H", date, timezone: PK_TZ } };
  if (granularity === "day") return { $dateToString: { format: "%Y-%m-%d", date, timezone: PK_TZ } };
  return {
    $dateToString: { format: "%Y-%m-%d", date: { $dateTrunc: { date, unit: "week", startOfWeek: "monday", timezone: PK_TZ } }, timezone: PK_TZ },
  };
}

/** Short axis label for a bucket key: "3 pm", "9 Dec", "wk 9 Dec". */
export function bucketLabel(key: string, granularity: Granularity): string {
  if (granularity === "hour") {
    const h = Number(key.slice(11, 13));
    return h === 0 ? "12 am" : h < 12 ? `${h} am` : h === 12 ? "12 pm" : `${h - 12} pm`;
  }
  return shortDate(key.slice(0, 10));
}

/** % change vs the previous value (null when there is nothing to compare with). */
export function pctChange(current: number, previous: number): number | null {
  if (!previous) return current ? null : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}
