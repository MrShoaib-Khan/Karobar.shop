/**
 * TCS, M&P and Trax: their merchant APIs are not publicly documented (PLAN D3), so these adapters
 * report NOT_CONFIGURED and the registry books through the mock instead.
 */
import { courierName, type Courier } from "@/constants/couriers";

import { CourierError, type CourierAdapter } from "./types";

export function createNotConfiguredAdapter(courier: Courier): CourierAdapter {
  const fail = async (): Promise<never> => {
    throw new CourierError("NOT_CONFIGURED", `${courierName(courier)} isn't connected yet. Bookings use the test courier.`);
  };
  return {
    provider: courier,
    courier,
    configured: false,
    book: fail,
    cancel: fail,
    track: fail,
    requestPickup: fail,
    requestReattempt: fail,
    parseWebhook: () => [],
  };
}
