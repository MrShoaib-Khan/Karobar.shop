import type { Courier } from "./couriers";

/** Courier problem claims (lost / damaged / "delivered but not received") — PLAN §4. */
export const CLAIM_TYPES = ["lost_in_transit", "damaged_by_courier", "delivered_not_received"] as const;
export type ClaimType = (typeof CLAIM_TYPES)[number];

export const CLAIM_TYPE_LABELS: Record<ClaimType, string> = {
  lost_in_transit: "Lost in transit",
  damaged_by_courier: "Damaged by courier",
  delivered_not_received: "Delivered but not received",
};

/** open → filed (with the courier) → reimbursed | rejected. */
export const CLAIM_STATUSES = ["open", "filed", "reimbursed", "rejected"] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export const CLAIM_STATUS_LABELS: Record<ClaimStatus, string> = {
  open: "Open",
  filed: "Filed with courier",
  reimbursed: "Reimbursed",
  rejected: "Rejected",
};

export interface CourierClaimRule {
  /** How the seller (or Karobar on their behalf) raises the claim. */
  howToFile: string;
  /** Proof the courier asks for. */
  proof: string;
  /** Working days until the courier decides; null = varies per contract. */
  minWorkingDays: number | null;
  maxWorkingDays: number | null;
}

/** Blueprint Module 6B, "Refund process — per courier". Couriers reimburse up to the declared value. */
export const COURIER_CLAIM_RULES: Record<Courier, CourierClaimRule> = {
  tcs: { howToFile: "Raise a claim with TCS", proof: "Pickup scan / manifest + photos", minWorkingDays: 7, maxWorkingDays: 15 },
  leopards: { howToFile: "Raise a dispute on the Leopards portal", proof: "Pickup scan + photos", minWorkingDays: 7, maxWorkingDays: 14 },
  mnp: { howToFile: "Contact your M&P account manager", proof: "Manifest + photos", minWorkingDays: null, maxWorkingDays: null },
  postex: { howToFile: "Raise a claim in the PostEx dashboard", proof: "Pickup scan (digital) + photos", minWorkingDays: 5, maxWorkingDays: 10 },
  trax: { howToFile: "Contact Trax support", proof: "Pickup scan + photos", minWorkingDays: null, maxWorkingDays: null },
};

/** Used for self-delivery or an unknown courier. */
export const DEFAULT_CLAIM_RULE: CourierClaimRule = { howToFile: "Contact the courier", proof: "Booking slip + photos", minWorkingDays: null, maxWorkingDays: null };

/** "7–15 working days" / "Varies per contract". */
export function claimTimelineText(rule: CourierClaimRule): string {
  if (rule.minWorkingDays == null || rule.maxWorkingDays == null) return "Varies per contract";
  return `${rule.minWorkingDays}–${rule.maxWorkingDays} working days`;
}
