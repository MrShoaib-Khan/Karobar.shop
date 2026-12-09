import type { ChannelType } from "@/constants/channels";
import { displayPhone } from "@/services/orders/format";

const TZ = "Asia/Karachi";
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });

/** "3:45 pm" today, "Yesterday", "Mon" this week, else "9 Dec". */
export function shortTime(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (dayKey(d) === dayKey(now)) return clockTime(iso);
  const yesterday = new Date(now.getTime() - 86_400_000);
  if (dayKey(d) === dayKey(yesterday)) return "Yesterday";
  if (now.getTime() - d.getTime() < 6 * 86_400_000) return d.toLocaleDateString("en-GB", { weekday: "short", timeZone: TZ });
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: TZ });
}

export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: TZ });
}

/** "Today", "Yesterday" or "9 Dec 2026" for day separators. */
export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (dayKey(d) === dayKey(now)) return "Today";
  if (dayKey(d) === dayKey(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: TZ });
}

export function sameDay(a: string, b: string): boolean {
  return dayKey(new Date(a)) === dayKey(new Date(b));
}

/** Customer's name, else their phone (WhatsApp) or a short Instagram label. */
export function contactName(c: { customerName: string | null; customerHandle: string; channelType: ChannelType }): string {
  if (c.customerName) return c.customerName;
  if (c.channelType === "whatsapp") return displayPhone(c.customerHandle) || c.customerHandle;
  return `Instagram user ${c.customerHandle.slice(-4)}`;
}

export function contactSubline(c: { customerName: string | null; customerHandle: string; channelType: ChannelType }): string {
  if (c.channelType === "whatsapp") return displayPhone(c.customerHandle) || c.customerHandle;
  return "Instagram";
}

export function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "")).toUpperCase();
}
