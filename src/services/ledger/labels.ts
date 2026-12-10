/** Plain-language ledger labels (safe for client components — no server imports). */
import type { LedgerEntryType } from "@/constants/ledger";

export const LEDGER_TYPE_LABELS: Record<LedgerEntryType, string> = {
  cod_expected: "COD to collect",
  cod_received: "COD received",
  prepaid_received: "Online / transfer payment",
  return_charge: "Return charges",
  shipping_charge: "Delivery charges",
  weight_adjustment: "Weight difference",
  refund: "Refund",
  platform_fee: "Karobar fee",
  claim: "Lost / damaged claim",
  payout: "Paid out to you",
  adjustment: "Adjustment",
};

/** "Rs" → integer PKR from a statement cell ("Rs. 2,450.00" → 2450). NaN when unreadable. */
export function parseRupees(value: unknown): number {
  if (typeof value === "number") return Math.round(value);
  const cleaned = String(value ?? "")
    .replace(/rs\.?|pkr/gi, "")
    .replace(/[,\s]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return Number.NaN;
  return Math.round(Number(cleaned));
}

/** Pakistan-time day boundaries for YYYY-MM-DD strings (Asia/Karachi is UTC+5 all year). */
const PK_OFFSET_MS = 5 * 60 * 60 * 1000;

export function pkDayStart(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) - PK_OFFSET_MS);
}

export function pkDayEnd(day: string): Date {
  return new Date(pkDayStart(day).getTime() + 24 * 60 * 60 * 1000 - 1);
}

/** First and last day (YYYY-MM-DD) of the Pakistan-time month containing `now`. */
export function pkMonthRange(now = new Date()): { from: string; to: string } {
  const pk = new Date(now.getTime() + PK_OFFSET_MS);
  const y = pk.getUTCFullYear();
  const m = pk.getUTCMonth();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const mm = String(m + 1).padStart(2, "0");
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, "0")}` };
}
