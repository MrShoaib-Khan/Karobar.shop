/**
 * Opening hours in the seller's timezone (Pakistan time, `Asia/Karachi`, by default).
 * Pure — no database access.
 */
import { DEFAULT_TIMEZONE, WEEKDAYS, type Weekday } from "@/constants/geo";

export interface DayHours {
  open: string;
  close: string;
  closed: boolean;
}

export type WeekHours = Partial<Record<Weekday, Partial<DayHours> | null | undefined>>;

export interface ShopHoursStatus {
  open: boolean;
  /** Local "YYYY-MM-DD HH:MM" of the next opening, null when every day is closed. */
  nextOpenAt: string | null;
  /** Plain label for the next opening, e.g. "today at 9:00 am", "tomorrow at 9:00 am", "Monday at 2:00 pm". */
  nextOpenLabel: string | null;
  /**
   * Identifies the current closed period (same value for every message until the shop opens
   * again), used to send the "we're closed" message once per period. Null while open.
   */
  closedPeriodKey: string | null;
}

const DAY_NAMES: Record<Weekday, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

function minutes(value: string | undefined, fallback: string): number {
  const m = HHMM.exec(value ?? "") ?? HHMM.exec(fallback)!;
  return Number(m[1]) * 60 + Number(m[2]);
}

function dayHours(hours: WeekHours, day: Weekday): { open: number; close: number; closed: boolean } {
  const d = hours[day] ?? {};
  return { open: minutes(d.open, "09:00"), close: minutes(d.close, "21:00"), closed: Boolean(d.closed) };
}

/** Local calendar parts of `now` in `timeZone`. */
export function localParts(now: Date, timeZone = DEFAULT_TIMEZONE): { date: string; weekday: Weekday; minutes: number } {
  let tz = timeZone;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    tz = DEFAULT_TIMEZONE;
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((p) => [p.type, p.value])
  );
  const weekday = parts.weekday.toLowerCase().slice(0, 3) as Weekday;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, weekday, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function clock(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h < 12 ? "am" : "pm";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

const hhmm = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

/**
 * Is the shop open at `now`? Days run `open`–`close`; a close time at or before the open time means
 * the shop is open past midnight (e.g. 18:00–02:00), and 00:00–00:00 means open all day.
 */
export function shopHoursStatus(hours: WeekHours | null | undefined, now: Date, timeZone = DEFAULT_TIMEZONE): ShopHoursStatus {
  const week = hours ?? {};
  const { date, weekday, minutes: t } = localParts(now, timeZone);
  const idx = WEEKDAYS.indexOf(weekday);
  const today = dayHours(week, weekday);
  const yesterday = dayHours(week, WEEKDAYS[(idx + 6) % 7]);

  const allDay = (d: { open: number; close: number }) => d.open === d.close;
  const overnight = (d: { open: number; close: number }) => d.close < d.open;

  let open = false;
  if (!today.closed) {
    if (allDay(today)) open = true;
    else if (overnight(today)) open = t >= today.open;
    else open = t >= today.open && t < today.close;
  }
  if (!open && !yesterday.closed && overnight(yesterday) && t < yesterday.close) open = true;

  if (open) return { open: true, nextOpenAt: null, nextOpenLabel: null, closedPeriodKey: null };

  for (let i = 0; i <= 7; i++) {
    const day = WEEKDAYS[(idx + i) % 7];
    const h = dayHours(week, day);
    if (h.closed) continue;
    if (i === 0 && t >= h.open) continue;
    const at = `${addDays(date, i)} ${hhmm(h.open)}`;
    const label = i === 0 ? `today at ${clock(h.open)}` : i === 1 ? `tomorrow at ${clock(h.open)}` : `${DAY_NAMES[day]} at ${clock(h.open)}`;
    return { open: false, nextOpenAt: at, nextOpenLabel: label, closedPeriodKey: at };
  }
  return { open: false, nextOpenAt: null, nextOpenLabel: null, closedPeriodKey: "closed" };
}
