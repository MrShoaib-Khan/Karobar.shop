import type { ShipmentStatus } from "@/constants/couriers";

/**
 * Maps a courier's free-text status ("Ready for Return", "Arrived at Station", "Delivered") onto
 * our normalized shipment status. Order matters: "undelivered" must win over "delivered", and
 * "ready for return" over "returned". Unknown text → null (event is stored but changes nothing).
 */
const RULES: [RegExp, ShipmentStatus][] = [
  [/ready\s*for\s*return|un-?deliver|refus|not\s*delivered|\brts\b|return\s*to\s*shipper\s*request|customer\s*(not\s*)?(available|cancel)/i, "ready_for_return"],
  [/being\s*return|out\s*for\s*return|return\s*in\s*(transit|process)|returning|in\s*return|return\s*initiated|return\s*dispatch/i, "returning"],
  [/returned/i, "returned"],
  [/delivered/i, "delivered"],
  [/out\s*for\s*delivery|assigned\s*to\s*(courier|rider)|with\s*rider|on\s*route\s*to\s*customer/i, "out_for_delivery"],
  [/attempt/i, "failed_attempt"],
  [/lost|missing/i, "lost"],
  [/cancel/i, "cancelled"],
  [/merchant'?s?\s*warehouse|unbooked|^booked$|consignment\s*booked|order\s*booked/i, "booked"],
  [/pick\s*-?up\s*(request|scheduled)|load\s*sheet/i, "pickup_scheduled"],
  [/picked|pick\s*-?up\s*(done|completed)|received\s*(at|by)\s*(origin|courier)/i, "picked_up"],
  [/arrived|dispatch|transit|warehouse|hub|station|en-?route|on\s*route|missroute|forwarded/i, "in_transit"],
];

export function mapStatusText(text: string | null | undefined): ShipmentStatus | null {
  if (!text) return null;
  for (const [re, status] of RULES) if (re.test(text)) return status;
  return null;
}

/** "+923001234567" → "03001234567" (Pakistani couriers expect local numbers). */
export function localPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("92") && digits.length === 12) return `0${digits.slice(2)}`;
  return digits;
}

/** Parses a courier date; invalid → fallback. */
export function parseCourierDate(value: unknown, fallback = new Date()): Date {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === "string" || typeof value === "number") {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return fallback;
}
