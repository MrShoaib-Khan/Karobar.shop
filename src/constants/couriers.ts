import type { OrderStatus } from "./orders";

export const COURIERS = ["tcs", "leopards", "mnp", "postex", "trax"] as const;
export type Courier = (typeof COURIERS)[number];

export interface CourierInfo {
  code: Courier;
  name: string;
  /** Days after delivery within which the courier remits COD (overdue alert after this). */
  payoutCycleDays: number;
  website: string;
}

export const COURIER_INFO: Record<Courier, CourierInfo> = {
  tcs: { code: "tcs", name: "TCS", payoutCycleDays: 10, website: "https://www.tcsexpress.com" },
  leopards: { code: "leopards", name: "Leopards Courier", payoutCycleDays: 10, website: "https://www.leopardscourier.com" },
  mnp: { code: "mnp", name: "M&P", payoutCycleDays: 15, website: "https://www.mulphilog.com" },
  postex: { code: "postex", name: "PostEx", payoutCycleDays: 5, website: "https://postex.pk" },
  trax: { code: "trax", name: "Trax", payoutCycleDays: 7, website: "https://trax.pk" },
};

export function courierName(code: Courier): string {
  return COURIER_INFO[code]?.name ?? code;
}

/** Shipment mode: booked with a courier, or delivered by the seller themselves. */
export const SHIPMENT_MODES = ["courier", "self"] as const;
export type ShipmentMode = (typeof SHIPMENT_MODES)[number];

/** Normalized shipment statuses (courier-specific statuses are mapped onto these). */
export const SHIPMENT_STATUSES = [
  "booked",
  "pickup_scheduled",
  "picked_up",
  "in_transit",
  "out_for_delivery",
  "delivered",
  "failed_attempt",
  "ready_for_return",
  "returning",
  "returned",
  "cancelled",
  "lost",
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

/**
 * Order status implied by a shipment status (null = no order change).
 * "ready_for_return" (refused) moves the order to return_initiated and notifies the seller.
 */
export const SHIPMENT_TO_ORDER_STATUS: Record<ShipmentStatus, OrderStatus | null> = {
  booked: null,
  pickup_scheduled: null,
  picked_up: "shipped",
  in_transit: "shipped",
  out_for_delivery: "shipped",
  delivered: "delivered",
  failed_attempt: null,
  ready_for_return: "return_initiated",
  returning: "return_initiated",
  returned: "returned",
  cancelled: null,
  lost: null,
};

/** Rate zones used by courier rate cards. */
export const SHIPPING_ZONES = ["same_city", "same_zone", "cross_zone"] as const;
export type ShippingZone = (typeof SHIPPING_ZONES)[number];

/** Geographic city zones (used to compute same_zone vs cross_zone). */
export const CITY_ZONES = ["north", "central", "south", "west"] as const;
export type CityZone = (typeof CITY_ZONES)[number];

/** Volumetric weight divisor: L×W×H (cm) ÷ 5000 = kg. */
export const VOLUMETRIC_DIVISOR = 5000;

export const COD_REMITTANCE_STATUSES = ["not_applicable", "pending", "remitted", "overdue", "disputed"] as const;
export type CodRemittanceStatus = (typeof COD_REMITTANCE_STATUSES)[number];
