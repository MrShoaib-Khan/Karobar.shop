/** Number formats for charts and stat tiles (integer PKR). */
import type { Metric } from "@/services/analytics/reports";

/** "Rs 950", "Rs 12k", "Rs 1.2M" — short money for axes, sparklines and tight tiles. */
export function rsShort(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}Rs ${trim(abs / 1_000_000)}M`;
  if (abs >= 1_000) return `${sign}Rs ${trim(abs / 1_000)}k`;
  return `${sign}Rs ${Math.round(abs)}`;
}

/** "12k", "950" — counts on axes. */
export function numShort(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${trim(n / 1_000_000)}M`;
  if (Math.abs(n) >= 1_000) return `${trim(n / 1_000)}k`;
  return String(Math.round(n));
}

function trim(v: number): string {
  return v >= 100 ? String(Math.round(v)) : v.toFixed(1).replace(/\.0$/, "");
}

export const num = (n: number) => n.toLocaleString("en-US");
export const pct = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)}%`;

export type Better = "up" | "down" | "neutral";

/** Change badge text + tone. `better: "down"` for rates where lower is good (cancellations, returns). */
export function changeInfo(m: Pick<Metric, "change" | "previous" | "value">, better: Better = "up"): { text: string; tone: "good" | "bad" | "flat"; direction: "up" | "down" | "flat" } {
  if (m.change === null) return { text: "New", tone: better === "down" ? "bad" : "good", direction: "up" };
  if (m.change === 0) return { text: "0%", tone: "flat", direction: "flat" };
  const direction = m.change > 0 ? "up" : "down";
  const abs = Math.abs(m.change);
  const text = `${abs >= 100 ? Math.round(abs) : abs.toFixed(abs < 10 ? 1 : 0).replace(/\.0$/, "")}%`;
  const good = better === "neutral" ? null : (direction === "up") === (better === "up");
  return { text, tone: good === null ? "flat" : good ? "good" : "bad", direction };
}
