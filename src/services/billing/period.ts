/**
 * Billing months in Pakistan time (Asia/Karachi is UTC+5 all year, no DST).
 * Pure helpers — safe in client components.
 */
const PK_OFFSET_MS = 5 * 60 * 60 * 1000;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export interface BillingPeriod {
  /** "2026-12" */
  key: string;
  /** First instant of the month in Pakistan (inclusive). */
  start: Date;
  /** First instant of the next month in Pakistan (exclusive). */
  end: Date;
}

export const PERIOD_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function parts(key: string): [number, number] {
  if (!PERIOD_KEY_RE.test(key)) throw new Error(`Invalid billing month "${key}"`);
  const [y, m] = key.split("-").map(Number);
  return [y, m];
}

/** The Pakistan-time month a moment falls in, e.g. "2026-12". */
export function periodKeyOf(date: Date): string {
  const pk = new Date(date.getTime() + PK_OFFSET_MS);
  return `${pk.getUTCFullYear()}-${String(pk.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function periodFromKey(key: string): BillingPeriod {
  const [y, m] = parts(key);
  return { key, start: new Date(Date.UTC(y, m - 1, 1) - PK_OFFSET_MS), end: new Date(Date.UTC(y, m, 1) - PK_OFFSET_MS) };
}

export function shiftPeriodKey(key: string, months: number): string {
  const [y, m] = parts(key);
  const d = new Date(Date.UTC(y, m - 1 + months, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export const currentPeriodKey = (now = new Date()) => periodKeyOf(now);
export const previousPeriodKey = (now = new Date()) => shiftPeriodKey(periodKeyOf(now), -1);
export const nextPeriodStart = (now = new Date()) => periodFromKey(shiftPeriodKey(periodKeyOf(now), 1)).start;

/** "December 2026" (or "Dec 2026" short). */
export function periodLabel(key: string, short = false): string {
  const [y, m] = parts(key);
  const name = MONTHS[m - 1];
  return `${short ? name.slice(0, 3) : name} ${y}`;
}

/** Same day of month in another period, clamped to its last day (31 Jan → 28 Feb), at noon PKT. */
export function sameDayIn(key: string, day: number): Date {
  const [y, m] = parts(key);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1, Math.min(day, last), 12) - PK_OFFSET_MS);
}

/** Day of month (1–31) in Pakistan time. */
export function pkDayOfMonth(date: Date): number {
  return new Date(date.getTime() + PK_OFFSET_MS).getUTCDate();
}

/** The last `count` period keys ending with `key` (oldest first). */
export function recentPeriodKeys(key: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => shiftPeriodKey(key, i - count + 1));
}
