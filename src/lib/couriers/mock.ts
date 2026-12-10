/**
 * Mock courier (the default when no courier keys are set). Booking returns a test tracking
 * number; status moves through the dev-only "advance status" action (`advanceMockShipment`) or,
 * with MOCK_COURIER_AUTO_PROGRESS=1, by time since booking when the cron sync polls it.
 */
import { randomInt } from "node:crypto";

import type { Courier, ShipmentStatus } from "@/constants/couriers";

import { asArray, asRecord, str } from "./http";
import { mapStatusText, parseCourierDate } from "./status";
import type { BookingRequest, BookingResult, CourierAdapter, CourierEvent, PickupRequest, PickupResult, ReattemptResult, TrackContext } from "./types";

/** Courier-style wording for each normalized status (what a real courier would send). */
export const MOCK_RAW_STATUS: Record<ShipmentStatus, string> = {
  booked: "Booked",
  pickup_scheduled: "Pickup Request Sent",
  picked_up: "Shipment Picked",
  in_transit: "Arrived at Station",
  out_for_delivery: "Out for Delivery",
  delivered: "Delivered",
  failed_attempt: "Delivery Attempted - Customer not reachable",
  ready_for_return: "Ready for Return",
  returning: "Being Return",
  returned: "Returned to Shipper",
  cancelled: "Cancelled",
  lost: "Lost",
};

/** The happy path the mock walks through, and the next step from each status. */
export const MOCK_FLOW: ShipmentStatus[] = ["booked", "pickup_scheduled", "picked_up", "in_transit", "out_for_delivery", "delivered"];

export function nextMockStatus(current: ShipmentStatus): ShipmentStatus | null {
  if (current === "failed_attempt") return "out_for_delivery";
  if (current === "ready_for_return") return "returning";
  if (current === "returning") return "returned";
  const i = MOCK_FLOW.indexOf(current);
  return i >= 0 && i < MOCK_FLOW.length - 1 ? MOCK_FLOW[i + 1] : null;
}

const HOUR = 3_600_000;

function nextPickupSlot(now = new Date()): Date {
  // Next day 11:00 Pakistan time (UTC+5).
  const d = new Date(now.getTime() + 24 * HOUR);
  d.setUTCHours(6, 0, 0, 0);
  return d;
}

export function createMockAdapter(courier: Courier): CourierAdapter {
  return {
    provider: "mock",
    courier,
    configured: true,

    async book(request: BookingRequest): Promise<BookingResult> {
      void request;
      const digits = String(randomInt(0, 1_000_000_000)).padStart(9, "0");
      return { trackingNumber: `TEST-${courier.toUpperCase()}-${digits}`, providerRef: null, labelUrl: null };
    },

    async cancel() {},

    async track(trackingNumber: string, context: TrackContext = {}): Promise<CourierEvent[]> {
      if (process.env.MOCK_COURIER_AUTO_PROGRESS !== "1" || !context.bookedAt) return [];
      const start = (context.pickupRequestedAt ?? context.bookedAt).getTime();
      const now = (context.now ?? new Date()).getTime();
      const steps: [ShipmentStatus, number][] = [
        ["picked_up", 2],
        ["in_transit", 8],
        ["out_for_delivery", 20],
        ["delivered", 26],
      ];
      return steps
        .filter(([, h]) => start + h * HOUR <= now)
        .map(([status, h]) => ({ trackingNumber, status, rawStatus: MOCK_RAW_STATUS[status], at: new Date(start + h * HOUR), location: null }));
    },

    async requestPickup(request: PickupRequest): Promise<PickupResult> {
      return { reference: `PU-${String(randomInt(0, 1_000_000)).padStart(6, "0")}-${request.trackingNumbers.length}`, scheduledFor: nextPickupSlot() };
    },

    async requestReattempt(): Promise<ReattemptResult> {
      return { method: "api", instructions: null };
    },

    /** Body: `{ trackingNumber, status | rawStatus, at?, location?, billedWeightGrams? }` or `{ events: [...] }`. */
    parseWebhook(body: unknown): CourierEvent[] {
      const root = asRecord(body);
      const list = Array.isArray(root.events) ? asArray(root.events) : [root];
      return list.flatMap((item) => {
        const e = asRecord(item);
        const trackingNumber = str(e.trackingNumber);
        const rawStatus = str(e.rawStatus) || str(e.status);
        const status = (Object.keys(MOCK_RAW_STATUS) as ShipmentStatus[]).find((s) => s === str(e.status)) ?? mapStatusText(rawStatus);
        if (!trackingNumber || !status) return [];
        return [
          {
            trackingNumber,
            status,
            rawStatus: str(e.rawStatus) || MOCK_RAW_STATUS[status],
            code: str(e.code) || null,
            at: parseCourierDate(e.at),
            location: str(e.location) || null,
            description: str(e.description) || null,
            billedWeightGrams: typeof e.billedWeightGrams === "number" ? e.billedWeightGrams : null,
          },
        ];
      });
    },
  };
}
