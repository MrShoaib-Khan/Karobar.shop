/**
 * Customer payloads returned by `/api/customers/*` and `src/services/customers`.
 * Phone/address are decrypted for the seller; ids are strings, dates ISO, money integer PKR.
 */
import type { AddressDTO, OrderSummaryDTO } from "./order";

export const CUSTOMER_SEGMENTS = ["new", "regular", "vip", "at_risk"] as const;
export type CustomerSegment = (typeof CUSTOMER_SEGMENTS)[number];

export const CUSTOMER_SEGMENT_LABELS: Record<CustomerSegment, string> = {
  new: "New",
  regular: "Regular",
  vip: "VIP",
  at_risk: "At risk",
};

export type CustomerStatus = "active" | "blocked";

export interface CustomerStatsDTO {
  ordersCount: number;
  deliveredCount: number;
  cancelledCount: number;
  returnedCount: number;
  /** Integer PKR of delivered orders. */
  totalSpent: number;
  /** totalSpent ÷ delivered orders (0 when none). */
  averageOrderValue: number;
  lastOrderAt: string | null;
}

export interface CustomerDTO {
  id: string;
  name: string;
  /** E.164 */
  phone: string | null;
  email: string | null;
  addresses: AddressDTO[];
  notes: string;
  tags: string[];
  /** 0 (safe) … 100 (high risk). Scoring arrives in Phase 3. */
  riskScore: number;
  riskFlags: string[];
  status: CustomerStatus;
  isBlocked: boolean;
  blockedReason: string | null;
  blockedAt: string | null;
  segment: CustomerSegment;
  stats: CustomerStatsDTO;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerDetailDTO {
  customer: CustomerDTO;
  orders: OrderSummaryDTO[];
}

export type CustomerSegmentCounts = Record<CustomerSegment | "all" | "blocked", number>;

export interface CustomerListDTO {
  items: CustomerDTO[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: CustomerSegmentCounts;
}
