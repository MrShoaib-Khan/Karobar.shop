/**
 * Seller-facing shipment shape. Never includes the courier cost, the fee breakdown or the
 * platform markup — only `shippingCharge` (the final price the seller pays).
 */
import { courierName, type CodRemittanceStatus, type Courier, type ShipmentStatus } from "@/constants/couriers";
import type { IShipment } from "@/models/Shipment";

const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);

/** Parcel is still at the seller: cancel / edit / pickup request are possible. */
export const PRE_PICKUP_SHIPMENT_STATUSES: readonly ShipmentStatus[] = ["booked", "pickup_scheduled"];
export const IN_TRANSIT_STATUSES: readonly ShipmentStatus[] = ["picked_up", "in_transit", "out_for_delivery"];
export const PROBLEM_STATUSES: readonly ShipmentStatus[] = ["failed_attempt", "ready_for_return", "returning", "lost"];
export const DONE_STATUSES: readonly ShipmentStatus[] = ["delivered", "returned"];
/** Statuses the tracking sync keeps polling. */
export const ACTIVE_STATUSES: readonly ShipmentStatus[] = [...PRE_PICKUP_SHIPMENT_STATUSES, ...IN_TRANSIT_STATUSES, "failed_attempt", "ready_for_return", "returning"];

export interface TrackingEventDTO {
  at: string;
  status: ShipmentStatus;
  rawStatus: string;
  location: string | null;
  description: string | null;
}

export interface ShipmentDTO {
  id: string;
  orderId: string;
  orderNumber: string | null;
  courier: Courier | null;
  courierName: string;
  /** Booked with the test courier (no real courier keys on this server). */
  testMode: boolean;
  trackingNumber: string | null;
  status: ShipmentStatus;
  courierStatus: string | null;
  /** What the seller pays for this parcel, integer PKR. */
  shippingCharge: number;
  codAmount: number;
  declaredWeightGrams: number;
  chargeableWeightGrams: number;
  billedWeightGrams: number | null;
  /** Extra charged because the courier weighed more than declared. */
  weightAdjustment: number;
  returnCharge: number;
  pieces: number;
  fragile: boolean;
  contents: string | null;
  destination: { name: string | null; phone: string | null; line1: string; area: string | null; city: string };
  pickup: { requestedAt: string | null; scheduledFor: string | null; reference: string | null };
  /** Newest first. */
  events: TrackingEventDTO[];
  bookedAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  returnedAt: string | null;
  cancelledAt: string | null;
  attempts: number;
  reattempt: { requestedAt: string | null; method: "api" | "manual" | null; note: string | null };
  returnAcceptedAt: string | null;
  codRemittance: { status: CodRemittanceStatus; expectedAt: string | null };
  /** Our printable label page. */
  labelPath: string;
  /** The courier's own slip, when it returned one. */
  courierLabelUrl: string | null;
  canCancel: boolean;
  canEdit: boolean;
  canRequestPickup: boolean;
  /** Failed delivery waiting for the seller: re-attempt or accept the return. */
  needsDecision: boolean;
  /** Plain-language problem, if any. */
  problem: string | null;
  /** Courier claim on this parcel (lost / damaged), if any. */
  claimStatus: "open" | "filed" | "reimbursed" | "rejected" | null;
  createdAt: string;
  updatedAt: string;
}

export function shipmentProblem(s: Pick<IShipment, "status" | "weightAdjustment" | "billedWeightGrams" | "declaredWeightGrams" | "reattempt" | "returnAcceptedAt" | "claimStatus">): string | null {
  switch (s.status) {
    case "failed_attempt":
      return "Delivery attempt failed — the courier will try again";
    case "ready_for_return":
      if (s.returnAcceptedAt) return "Return accepted — parcel coming back";
      if (s.reattempt?.requestedAt) return "Re-attempt requested";
      return "Customer refused or wasn't available. Re-attempt or accept the return?";
    case "returning":
      return "Parcel is coming back to you";
    case "lost":
      if (s.claimStatus === "reimbursed") return null;
      if (s.claimStatus === "rejected") return null;
      if (s.claimStatus === "open" || s.claimStatus === "filed") return "Lost — your claim is waiting for the courier's decision";
      return "The courier reported this parcel lost — open a claim";
    default:
      break;
  }
  if ((s.weightAdjustment ?? 0) > 0) return `Courier weighed ${((s.billedWeightGrams ?? 0) / 1000).toFixed(1)} kg (you declared ${(s.declaredWeightGrams / 1000).toFixed(1)} kg)`;
  return null;
}

export function toShipmentDTO(s: IShipment): ShipmentDTO {
  const preParcel = PRE_PICKUP_SHIPMENT_STATUSES.includes(s.status) && !s.pickedUpAt;
  return {
    id: s._id.toString(),
    orderId: s.orderId.toString(),
    orderNumber: s.orderNumber ?? null,
    courier: s.courier ?? null,
    courierName: s.courier ? courierName(s.courier) : "Self delivery",
    testMode: s.provider === "mock",
    trackingNumber: s.trackingNumber ?? null,
    status: s.status,
    courierStatus: s.courierStatus ?? null,
    shippingCharge: s.shippingCharge ?? 0,
    codAmount: s.codAmount ?? 0,
    declaredWeightGrams: s.declaredWeightGrams,
    chargeableWeightGrams: s.chargeableWeightGrams || s.declaredWeightGrams,
    billedWeightGrams: s.billedWeightGrams ?? null,
    weightAdjustment: s.weightAdjustment ?? 0,
    returnCharge: s.returnCharge ?? 0,
    pieces: s.pieces ?? 1,
    fragile: Boolean(s.fragile),
    contents: s.contents ?? null,
    destination: {
      name: s.destination?.name ?? null,
      phone: s.destination?.phone ?? null,
      line1: s.destination?.line1 ?? "",
      area: s.destination?.area ?? null,
      city: s.destination?.city ?? "",
    },
    pickup: { requestedAt: iso(s.pickupRequestedAt), scheduledFor: iso(s.pickup?.scheduledFor), reference: s.pickup?.reference ?? null },
    events: [...(s.trackingEvents ?? [])]
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .map((e) => ({ at: iso(e.at)!, status: e.status, rawStatus: e.rawStatus, location: e.location ?? null, description: e.description ?? null })),
    bookedAt: iso(s.bookedAt),
    pickedUpAt: iso(s.pickedUpAt),
    deliveredAt: iso(s.deliveredAt),
    returnedAt: iso(s.returnedAt),
    cancelledAt: iso(s.cancelledAt),
    attempts: s.attempts ?? 0,
    reattempt: { requestedAt: iso(s.reattempt?.requestedAt), method: s.reattempt?.method ?? null, note: s.reattempt?.note ?? null },
    returnAcceptedAt: iso(s.returnAcceptedAt),
    codRemittance: { status: s.codRemittance?.status ?? "not_applicable", expectedAt: iso(s.codRemittance?.expectedAt) },
    labelPath: `/print/label/${s._id.toString()}`,
    courierLabelUrl: s.labelUrl ?? null,
    canCancel: s.isActive !== false && preParcel,
    canEdit: s.isActive !== false && preParcel,
    canRequestPickup: s.isActive !== false && s.status === "booked",
    needsDecision: (s.status === "ready_for_return" || s.status === "failed_attempt") && !s.returnAcceptedAt && !s.reattempt?.requestedAt,
    problem: shipmentProblem(s),
    claimStatus: s.claimStatus ?? null,
    createdAt: iso(s.createdAt)!,
    updatedAt: iso(s.updatedAt)!,
  };
}
