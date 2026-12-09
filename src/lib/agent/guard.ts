/**
 * Anti-hallucination guard: every rupee amount in a reply must come from a tool result of this
 * turn (prices, totals), the seller's own FAQs/instructions, or the order summary the customer is
 * confirming. Pure — no database access.
 */
import { formatRs } from "@/services/orders/format";

const NUM = String.raw`(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d{1,2})?`;
const PREFIX = String.raw`(?:rs\.?|pkr|₨|rupees?|روپے)`;
const SUFFIX = String.raw`(?:\/-|\s*(?:rs\.?|pkr|rupees?|rupay|rupaye|rupey|rupee|روپے|روپیہ)(?![a-z]))`;

/** "Rs 2,500", "Rs.2500", "PKR 2500", "₨2,500", "2,500/-", "2500 rupees", "2500 روپے" … */
const AMOUNT_RE = new RegExp(String.raw`${PREFIX}\s*${NUM}|${NUM}${SUFFIX}`, "giu");

const toInt = (raw: string) => Number(raw.replace(/,/g, ""));

/** Every rupee amount written in `text` (integers, in order of appearance). */
export function extractRupeeAmounts(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(AMOUNT_RE)) {
    const raw = m[1] ?? m[2];
    if (raw) out.push(toInt(raw));
  }
  return out;
}

/** Rewrites every rupee amount as `Rs 2,500` (the format customers see everywhere in Karobar). */
export function normalizeRupees(text: string): string {
  return text.replace(AMOUNT_RE, (match, a?: string, b?: string) => {
    const raw = a ?? b;
    if (!raw) return match;
    return formatRs(toInt(raw));
  });
}

/** All numbers anywhere inside a JSON-like value (tool outputs). */
export function collectNumbers(value: unknown, into: Set<number> = new Set(), depth = 0): Set<number> {
  if (depth > 8 || value == null) return into;
  if (typeof value === "number" && Number.isFinite(value)) into.add(Math.round(value));
  else if (Array.isArray(value)) value.forEach((v) => collectNumbers(v, into, depth + 1));
  else if (typeof value === "object") Object.values(value as Record<string, unknown>).forEach((v) => collectNumbers(v, into, depth + 1));
  else if (typeof value === "string") extractRupeeAmounts(value).forEach((n) => into.add(n));
  return into;
}

/** Amounts written in seller-provided text (FAQ answers like "Delivery is Rs 200"). */
export function amountsInText(...texts: (string | null | undefined)[]): Set<number> {
  const out = new Set<number>();
  for (const t of texts) if (t) extractRupeeAmounts(t).forEach((n) => out.add(n));
  return out;
}

export interface GuardResult {
  ok: boolean;
  amounts: number[];
  unknown: number[];
}

/**
 * Checks the reply's amounts against the allowed set. Also accepted: quantity × an allowed price
 * (up to 10) and that plus one other allowed amount (e.g. 2 × Rs 3,800 + Rs 200 delivery).
 */
export function checkAmounts(reply: string, allowed: Set<number>): GuardResult {
  const amounts = extractRupeeAmounts(reply);
  // Tool outputs also hold stock counts and quantities; only rupee-sized values (≥ Rs 50) combine.
  const base = [...allowed].filter((a) => a >= 50);
  const multiples = new Set<number>();
  for (const a of base) for (let q = 1; q <= 10; q++) multiples.add(a * q);
  const ok = (n: number) => {
    if (n === 0 || allowed.has(n) || multiples.has(n)) return true;
    for (const b of base) if (multiples.has(n - b)) return true;
    return false;
  };
  const unknown = amounts.filter((n) => !ok(n));
  return { ok: unknown.length === 0, amounts, unknown: [...new Set(unknown)] };
}
