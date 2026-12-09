export const RETURN_REASONS = [
  "damaged",
  "wrong_item",
  "not_as_described",
  "size_issue",
  "quality_issue",
  "missing_item",
  "changed_mind",
  "late_delivery",
  "other",
] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

export const RETURN_REASON_LABELS: Record<ReturnReason, string> = {
  damaged: "Item arrived damaged",
  wrong_item: "Wrong item received",
  not_as_described: "Not as described",
  size_issue: "Size / fit issue",
  quality_issue: "Quality issue",
  missing_item: "Item missing from parcel",
  changed_mind: "Changed my mind",
  late_delivery: "Delivered too late",
  other: "Other",
};

export const RETURN_TYPES = ["return", "exchange", "wrong_item", "damaged", "refused", "lost"] as const;
export type ReturnType = (typeof RETURN_TYPES)[number];

export const RETURN_STATUSES = [
  "requested",
  "approved",
  "partially_approved",
  "rejected",
  "received",
  "completed",
  "cancelled",
  "escalated",
] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export const RETURN_RESOLUTIONS = ["refund", "exchange", "reship", "none"] as const;
export type ReturnResolution = (typeof RETURN_RESOLUTIONS)[number];

export const RETURN_SHIPPING_PAYERS = ["seller", "customer", "depends_on_reason"] as const;
export type ReturnShippingPayer = (typeof RETURN_SHIPPING_PAYERS)[number];

export const DEFAULT_RETURN_WINDOW_DAYS = 7;
