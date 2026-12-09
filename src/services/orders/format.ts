/**
 * Pure display helpers shared by the order/customer services and UI (safe to import in client
 * components — no server imports here).
 */
import { formatPhone } from "@/lib/phone";

/** `Rs 3,500` (integer PKR). */
export function formatRs(amount: number | null | undefined): string {
  const n = Math.round(amount ?? 0);
  const sign = n < 0 ? "-" : "";
  return `${sign}Rs ${Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}

/** `0300 1234567` for Pakistani numbers, international format otherwise. */
export function displayPhone(e164: string | null | undefined): string {
  return e164 ? formatPhone(e164) : "";
}

const TZ = "Asia/Karachi";

/** `9 Dec 2026` */
export function formatDate(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: TZ });
}

/** `9 Dec, 3:45 pm` (adds the year when it isn't this year). */
export function formatDateTime(iso: string | Date | null | undefined, now = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  const sameYear = d.toLocaleDateString("en-GB", { year: "numeric", timeZone: TZ }) === now.toLocaleDateString("en-GB", { year: "numeric", timeZone: TZ });
  return d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: TZ,
  });
}

/** "Lawn suit (M, Red)" */
export function itemLabel(item: { name: string; variantSelection?: { option: string }[] }): string {
  const opts = (item.variantSelection ?? []).map((v) => v.option).filter(Boolean);
  return opts.length ? `${item.name} (${opts.join(", ")})` : item.name;
}

/** One line: "House 5, Street 2, Gulberg, Lahore" */
export function addressLine(a: { line1?: string; line2?: string; area?: string; city?: string; province?: string; landmark?: string } | null | undefined): string {
  if (!a) return "";
  return [a.line1, a.line2, a.area, a.city].filter(Boolean).join(", ");
}

/** Today in Pakistan time as YYYY-MM-DD. */
export function pkToday(now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: TZ });
}
