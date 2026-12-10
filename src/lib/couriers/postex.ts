/**
 * PostEx merchant API client (env: POSTEX_API_TOKEN, optional POSTEX_BASE_URL,
 * POSTEX_PICKUP_ADDRESS_CODE).
 *
 * Verified from public sources: production base https://api.postex.pk/services/integration/api/order,
 * auth header `token`, `POST /v3/create-order`, `GET /v1/track-order/{trackingNumber}`.
 * Everything else (body field names, response fields, cancel / load-sheet endpoints, status codes,
 * webhook body) follows PostEx's merchant integration guide as commonly integrated but could not be
 * checked against an official public document — each such detail lives in ONE function below,
 * marked UNVERIFIED, so it can be fixed in one place once we have merchant access.
 */
import type { ShipmentStatus } from "@/constants/couriers";

import { asArray, asRecord, courierFetch, str } from "./http";
import { localPhone, mapStatusText, parseCourierDate } from "./status";
import { CourierError, type BookingRequest, type CourierAdapter, type CourierEvent } from "./types";

export const POSTEX_DEFAULT_BASE_URL = "https://api.postex.pk/services/integration/api/order";

export interface PostExConfig {
  token: string;
  baseUrl: string;
  pickupAddressCode?: string | null;
}

export function postExConfigFromEnv(env: NodeJS.ProcessEnv = process.env): PostExConfig | null {
  const token = env.POSTEX_API_TOKEN?.trim();
  if (!token) return null;
  return { token, baseUrl: (env.POSTEX_BASE_URL?.trim() || POSTEX_DEFAULT_BASE_URL).replace(/\/+$/, ""), pickupAddressCode: env.POSTEX_PICKUP_ADDRESS_CODE?.trim() || null };
}

/** UNVERIFIED: create-order body field names (PostEx integration guide v3). */
export function buildPostExOrder(req: BookingRequest, config: PostExConfig) {
  return {
    orderRefNumber: req.reference,
    invoicePayment: req.codAmount,
    orderDetail: req.contents.slice(0, 200),
    customerName: req.consignee.name,
    customerPhone: localPhone(req.consignee.phone),
    deliveryAddress: req.consignee.address,
    cityName: req.destinationCityCode || req.consignee.city,
    invoiceDivision: 1,
    items: req.pieces,
    orderType: "Normal",
    transactionNotes: [req.fragile ? "FRAGILE - handle with care" : "", req.instructions ?? ""].filter(Boolean).join(". ") || undefined,
    ...(config.pickupAddressCode ? { pickupAddressCode: config.pickupAddressCode } : {}),
  };
}

/** UNVERIFIED: PostEx status codes. Falls back to the status text. */
const POSTEX_CODES: Record<string, ShipmentStatus> = {
  "0001": "booked", // At Merchant's Warehouse
  "0002": "returned",
  "0003": "in_transit", // At PostEx Warehouse
  "0004": "in_transit", // Package on Route
  "0005": "delivered",
  "0006": "returned",
  "0007": "returned",
  "0008": "ready_for_return", // Delivery Under Review (refused / undelivered)
  "0013": "failed_attempt", // Attempt Made
};

export function mapPostExStatus(code: string | null | undefined, message: string | null | undefined): ShipmentStatus | null {
  return mapStatusText(message) ?? (code ? POSTEX_CODES[code] ?? null : null);
}

/** UNVERIFIED: track-order response shape (`dist.transactionStatusHistory[]`). */
export function parsePostExTracking(trackingNumber: string, body: unknown): CourierEvent[] {
  const dist = asRecord(asRecord(body).dist);
  const history = asArray(dist.transactionStatusHistory);
  const events = history.flatMap((item) => {
    const h = asRecord(item);
    const message = str(h.transactionStatusMessage) || str(h.transactionStatus);
    const code = str(h.transactionStatusMessageCode) || null;
    const status = mapPostExStatus(code, message);
    if (!status) return [];
    return [{ trackingNumber, status, rawStatus: message || code || status, code, at: parseCourierDate(h.modifiedDatetime ?? h.updatedAt ?? h.createdDatetime), location: null }];
  });
  if (!events.length && str(dist.transactionStatus)) {
    const status = mapPostExStatus(null, str(dist.transactionStatus));
    if (status) events.push({ trackingNumber, status, rawStatus: str(dist.transactionStatus), code: null, at: parseCourierDate(dist.transactionDate ?? dist.orderDate), location: null });
  }
  return events;
}

function assertOk(body: unknown, action: string): Record<string, unknown> {
  const r = asRecord(body);
  const code = str(r.statusCode);
  if (code && code !== "200") throw new CourierError("COURIER_REJECTED", `PostEx couldn't ${action}: ${str(r.statusMessage) || code}`, body);
  return r;
}

export function createPostExAdapter(config: PostExConfig): CourierAdapter {
  const headers = { token: config.token, "Content-Type": "application/json", Accept: "application/json" };
  const url = (path: string) => `${config.baseUrl}${path}`;

  return {
    provider: "postex",
    courier: "postex",
    configured: true,

    async book(request) {
      const body = assertOk(await courierFetch(url("/v3/create-order"), { method: "POST", headers, body: JSON.stringify(buildPostExOrder(request, config)) }), "book this parcel");
      const trackingNumber = str(asRecord(body.dist).trackingNumber);
      if (!trackingNumber) throw new CourierError("COURIER_REJECTED", "PostEx didn't return a tracking number", body);
      return { trackingNumber, providerRef: null, labelUrl: null };
    },

    /** UNVERIFIED: `PUT /v1/cancel-order` with `{ trackingNumber }`. */
    async cancel(trackingNumber) {
      assertOk(await courierFetch(url("/v1/cancel-order"), { method: "PUT", headers, body: JSON.stringify({ trackingNumber }) }), "cancel this booking");
    },

    async track(trackingNumber) {
      const body = assertOk(await courierFetch(url(`/v1/track-order/${encodeURIComponent(trackingNumber)}`), { method: "GET", headers }), "track this parcel");
      return parsePostExTracking(trackingNumber, body);
    },

    /** UNVERIFIED: pickups are requested by generating a load sheet (`POST /v2/generate-load-sheet`). */
    async requestPickup(request) {
      await courierFetch(url("/v2/generate-load-sheet"), {
        method: "POST",
        headers,
        body: JSON.stringify({ trackingNumbers: request.trackingNumbers, ...(config.pickupAddressCode ? { pickupAddress: config.pickupAddressCode } : {}) }),
      });
      return { reference: null, scheduledFor: null };
    },

    async requestReattempt() {
      return { method: "manual" as const, instructions: "Ask for a re-attempt in your PostEx merchant dashboard (or call PostEx support)." };
    },

    /** UNVERIFIED: webhook body `{ trackingNumber, orderStatus | transactionStatus, statusCode?, updatedAt? }`. */
    parseWebhook(body) {
      const root = asRecord(body);
      const list = Array.isArray(root.data) ? asArray(root.data) : [root];
      return list.flatMap((item) => {
        const e = asRecord(item);
        const trackingNumber = str(e.trackingNumber);
        const message = str(e.orderStatus) || str(e.transactionStatus) || str(e.status);
        const code = str(e.statusCode) || str(e.transactionStatusMessageCode) || null;
        const status = mapPostExStatus(code, message);
        if (!trackingNumber || !status) return [];
        return [{ trackingNumber, status, rawStatus: message || code || status, code, at: parseCourierDate(e.updatedAt ?? e.timestamp), location: null }];
      });
    },
  };
}
