/** Courier adapter contract (PLAN D3): one interface, a mock, real PostEx/Leopards clients, NOT_CONFIGURED for the rest. */
import type { Courier, ShipmentStatus } from "@/constants/couriers";

export interface DimensionsCm {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

export interface CourierParty {
  name: string;
  /** Local format, e.g. 03001234567. */
  phone: string;
  address: string;
  city: string;
  email?: string | null;
}

export interface BookingRequest {
  courier: Courier;
  /** Our order number (KRB-1042) — the courier's order reference. */
  reference: string;
  shipper: CourierParty;
  consignee: CourierParty;
  /** Courier-specific destination city code when known (City.courierCodes). */
  destinationCityCode?: string | null;
  weightGrams: number;
  dimensionsCm?: DimensionsCm | null;
  pieces: number;
  /** Integer PKR the rider collects; 0 for prepaid. */
  codAmount: number;
  fragile: boolean;
  /** Short contents description. */
  contents: string;
  instructions?: string | null;
}

export interface BookingResult {
  trackingNumber: string;
  providerRef?: string | null;
  /** Courier-hosted label / slip, if the courier returns one (we always have our own print page). */
  labelUrl?: string | null;
}

/** One normalized tracking event. */
export interface CourierEvent {
  trackingNumber: string;
  status: ShipmentStatus;
  rawStatus: string;
  code?: string | null;
  at: Date;
  location?: string | null;
  description?: string | null;
  /** Weight the courier weighed/billed, when reported. */
  billedWeightGrams?: number | null;
}

export interface TrackContext {
  bookedAt?: Date | null;
  pickupRequestedAt?: Date | null;
  now?: Date;
}

export interface PickupRequest {
  trackingNumbers: string[];
  address: CourierParty;
}

export interface PickupResult {
  reference: string | null;
  scheduledFor: Date | null;
}

export interface ReattemptResult {
  /** "api": the courier was asked through its API; "manual": the seller must contact the courier. */
  method: "api" | "manual";
  /** Plain-language next step for the seller when manual. */
  instructions: string | null;
}

export interface CourierAdapter {
  /** "mock", "postex", "leopards" or "<courier>" for NOT_CONFIGURED adapters. */
  provider: string;
  courier: Courier;
  /** False for NOT_CONFIGURED adapters (callers fall back to the mock). */
  configured: boolean;
  book(request: BookingRequest): Promise<BookingResult>;
  cancel(trackingNumber: string): Promise<void>;
  track(trackingNumber: string, context?: TrackContext): Promise<CourierEvent[]>;
  requestPickup(request: PickupRequest): Promise<PickupResult>;
  requestReattempt(trackingNumber: string, note?: string | null): Promise<ReattemptResult>;
  /** Normalizes a webhook body into events (unknown shapes → []). */
  parseWebhook(body: unknown): CourierEvent[];
}

export type CourierErrorCode = "NOT_CONFIGURED" | "COURIER_ERROR" | "COURIER_REJECTED" | "NOT_SUPPORTED";

export class CourierError extends Error {
  readonly code: CourierErrorCode;
  readonly details?: unknown;
  constructor(code: CourierErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "CourierError";
    this.code = code;
    this.details = details;
  }
}

export function isCourierError(error: unknown): error is CourierError {
  return error instanceof CourierError;
}
