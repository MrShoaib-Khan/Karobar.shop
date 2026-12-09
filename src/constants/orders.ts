/**
 * Order status machine.
 *
 *   pending → confirmed → processing → shipped → delivered
 *   cancelled: only before pickup (pending / confirmed / processing)
 *   shipped | delivered → return_initiated → returned
 *   return_initiated → shipped (courier re-attempt after a refusal)
 */
export const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "return_initiated",
  "returned",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  processing: "Processing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  return_initiated: "Return initiated",
  returned: "Returned",
};

export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["processing", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered", "return_initiated"],
  delivered: ["return_initiated"],
  cancelled: [],
  return_initiated: ["returned", "shipped"],
  returned: [],
};

/** Statuses in which the parcel has not been handed to a courier yet. */
export const PRE_PICKUP_STATUSES: readonly OrderStatus[] = [
  "pending",
  "confirmed",
  "processing",
];

/** Terminal statuses: no further transitions. */
export const FINAL_ORDER_STATUSES: readonly OrderStatus[] = ["cancelled", "returned"];

/** Statuses in which stock is held by the order (reserved at placement). */
export const STOCK_HOLDING_STATUSES: readonly OrderStatus[] = [
  "pending",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
];

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === "string" && (ORDER_STATUSES as readonly string[]).includes(value);
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

export function allowedTransitions(from: OrderStatus): readonly OrderStatus[] {
  return ORDER_TRANSITIONS[from] ?? [];
}

/**
 * True while the order can still be edited or cancelled without RTO charges:
 * status is pre-pickup and the courier has not recorded a pickup.
 */
export function isBeforePickup(order: {
  status: OrderStatus;
  pickedUpAt?: Date | string | null;
}): boolean {
  return PRE_PICKUP_STATUSES.includes(order.status) && !order.pickedUpAt;
}

/** Default seller confirmation SLA (hours) before an unconfirmed order is auto-cancelled. */
export const DEFAULT_CONFIRM_SLA_HOURS = 24;

/** Default maximum COD order value (PKR). */
export const DEFAULT_COD_LIMIT = 50_000;

export const ORDER_NUMBER_PREFIX = "KRB-";
/** Counter start: the first order number is KRB-1001. */
export const ORDER_NUMBER_START = 1000;
