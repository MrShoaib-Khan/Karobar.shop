import { STATUS_STYLES } from "@/components/ui/Badge";

/** 800 → "0.8 kg", 2400 → "2.4 kg". */
export function formatKg(grams: number | null | undefined): string {
  const kg = Math.max(0, grams ?? 0) / 1000;
  return `${kg >= 10 ? kg.toFixed(0) : kg.toFixed(1).replace(/\.0$/, "")} kg`;
}

export function formatDays(d: { min: number; max: number } | null | undefined): string {
  if (!d) return "";
  if (d.min === d.max) return d.min === 1 ? "Next day" : `${d.min} days`;
  return `${d.min}–${d.max} days`;
}

export function shipmentStatusLabel(status: string): string {
  return STATUS_STYLES[status]?.label ?? status;
}

/** Plain-language courier event: "Shipment Picked" stays, codes get the normalized label. */
export function eventLabel(e: { status: string; rawStatus: string }): string {
  return e.rawStatus && !/^\d+$/.test(e.rawStatus) ? e.rawStatus : shipmentStatusLabel(e.status);
}
