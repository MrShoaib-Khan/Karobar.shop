/**
 * Leopards Courier merchant API client (env: LEOPARDS_API_KEY, LEOPARDS_API_PASSWORD, optional
 * LEOPARDS_BASE_URL — staging: https://merchantapistaging.leopardscourier.com/api).
 *
 * Verified from public sources (merchant API base URLs and the developifynet/leopardscod-php client):
 * every call sends `api_key` + `api_password`; GET → query string, POST → form-encoded body;
 * `GET getAllCities/format/json/` → `{ status, city_list }`;
 * `POST bookPacket/format/json/` (booked_packet_weight in grams, booked_packet_vol_weight_w/h/l,
 * booked_packet_no_piece, booked_packet_collect_amount, booked_packet_order_id, origin_city,
 * destination_city, shipment_* and consignment_* fields, special_instructions) → `{ status, track_number, slip_link }`;
 * `GET trackBookedPacket/format/json/?track_numbers=` → `{ status, packet_list }`.
 * Cancel, load sheet (pickup), shipper advice (re-attempt), the tracking-detail field names and the
 * webhook body are UNVERIFIED — each isolated in one function below.
 */
import { asArray, asRecord, courierFetch, str } from "./http";
import { localPhone, mapStatusText, parseCourierDate } from "./status";
import { CourierError, type BookingRequest, type CourierAdapter, type CourierEvent } from "./types";

export const LEOPARDS_DEFAULT_BASE_URL = "https://merchantapi.leopardscourier.com/api";

export interface LeopardsConfig {
  apiKey: string;
  apiPassword: string;
  baseUrl: string;
}

export function leopardsConfigFromEnv(env: NodeJS.ProcessEnv = process.env): LeopardsConfig | null {
  const apiKey = env.LEOPARDS_API_KEY?.trim();
  const apiPassword = env.LEOPARDS_API_PASSWORD?.trim();
  if (!apiKey || !apiPassword) return null;
  return { apiKey, apiPassword, baseUrl: (env.LEOPARDS_BASE_URL?.trim() || LEOPARDS_DEFAULT_BASE_URL).replace(/\/+$/, "") };
}

const cityKey = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");

export function buildLeopardsBooking(req: BookingRequest, destinationCityId: string) {
  const d = req.dimensionsCm;
  return {
    booked_packet_weight: String(Math.max(1, Math.round(req.weightGrams))),
    ...(d ? { booked_packet_vol_weight_w: String(d.widthCm), booked_packet_vol_weight_h: String(d.heightCm), booked_packet_vol_weight_l: String(d.lengthCm) } : {}),
    booked_packet_no_piece: String(req.pieces),
    booked_packet_collect_amount: String(req.codAmount),
    booked_packet_order_id: req.reference,
    origin_city: "self",
    destination_city: destinationCityId,
    shipment_name_eng: req.shipper.name || "self",
    shipment_email: req.shipper.email || "self",
    shipment_phone: localPhone(req.shipper.phone) || "self",
    shipment_address: req.shipper.address || "self",
    consignment_name_eng: req.consignee.name,
    consignment_email: req.consignee.email || "",
    consignment_phone: localPhone(req.consignee.phone),
    consignment_address: req.consignee.address,
    special_instructions: [req.fragile ? "FRAGILE - handle with care" : "", req.contents, req.instructions ?? ""].filter(Boolean).join(". ").slice(0, 250) || "-",
  };
}

/** UNVERIFIED: tracking detail rows (`Tracking Detail[]` with Status / Activity_datetime / Reason) and weight field. */
export function parseLeopardsPacket(trackingNumber: string, packet: unknown): CourierEvent[] {
  const p = asRecord(packet);
  const weight = Number(str(p.arrival_dispatch_weight) || str(p.booked_packet_weight) || NaN);
  const billedWeightGrams = Number.isFinite(weight) && weight > 0 ? Math.round(weight) : null;
  const rows = asArray(p["Tracking Detail"] ?? p.tracking_detail ?? p.TrackingDetail);
  const events: CourierEvent[] = rows.flatMap((item) => {
    const r = asRecord(item);
    const raw = str(r.Status) || str(r.status);
    const status = mapStatusText(raw);
    if (!status) return [];
    const reason = str(r.Reason) || str(r.reason);
    return [{ trackingNumber, status, rawStatus: raw, code: null, at: parseCourierDate(r.Activity_datetime ?? r.Activity_Date ?? r.activity_date), location: str(r.Station) || null, description: reason || null }];
  });
  const current = str(p.booked_packet_status);
  const currentStatus = mapStatusText(current);
  if (currentStatus && !events.some((e) => e.rawStatus === current)) {
    events.push({ trackingNumber, status: currentStatus, rawStatus: current, code: null, at: parseCourierDate(p.status_date ?? p.last_update, new Date()), location: null });
  }
  if (billedWeightGrams) events.forEach((e) => (e.billedWeightGrams = billedWeightGrams));
  return events;
}

export function createLeopardsAdapter(config: LeopardsConfig): CourierAdapter {
  const auth = { api_key: config.apiKey, api_password: config.apiPassword };
  const endpoint = (method: string) => `${config.baseUrl}/${method}/format/json/`;

  const get = async (method: string, params: Record<string, string> = {}) =>
    asRecord(await courierFetch(`${endpoint(method)}?${new URLSearchParams({ ...auth, ...params })}`, { method: "GET", headers: { Accept: "application/json" } }));
  const post = async (method: string, params: Record<string, string>) =>
    asRecord(
      await courierFetch(endpoint(method), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body: new URLSearchParams({ ...auth, ...params }).toString(),
      })
    );
  const ensure = (body: Record<string, unknown>, action: string) => {
    if (Number(body.status) !== 1) throw new CourierError("COURIER_REJECTED", `Leopards couldn't ${action}: ${str(body.error) || "unknown error"}`, body);
    return body;
  };

  let cityIds: Map<string, string> | null = null;
  async function destinationCityId(req: BookingRequest): Promise<string> {
    if (req.destinationCityCode) return req.destinationCityCode;
    if (!cityIds) {
      const body = ensure(await get("getAllCities"), "load its city list");
      cityIds = new Map(asArray(body.city_list).map((c) => [cityKey(str(asRecord(c).name)), str(asRecord(c).id)]));
    }
    const id = cityIds.get(cityKey(req.consignee.city));
    if (!id) throw new CourierError("COURIER_REJECTED", `Leopards doesn't list the city "${req.consignee.city}"`);
    return id;
  }

  return {
    provider: "leopards",
    courier: "leopards",
    configured: true,

    async book(request) {
      const body = ensure(await post("bookPacket", buildLeopardsBooking(request, await destinationCityId(request))), "book this parcel");
      const trackingNumber = str(body.track_number);
      if (!trackingNumber) throw new CourierError("COURIER_REJECTED", "Leopards didn't return a tracking number", body);
      return { trackingNumber, providerRef: null, labelUrl: str(body.slip_link) || null };
    },

    /** UNVERIFIED: `POST cancelBookedPackets` with comma-separated `cn_numbers`. */
    async cancel(trackingNumber) {
      ensure(await post("cancelBookedPackets", { cn_numbers: trackingNumber }), "cancel this booking");
    },

    async track(trackingNumber) {
      const body = ensure(await get("trackBookedPacket", { track_numbers: trackingNumber }), "track this parcel");
      const packet = asArray(body.packet_list).find((p) => str(asRecord(p).track_number) === trackingNumber) ?? asArray(body.packet_list)[0];
      return packet ? parseLeopardsPacket(trackingNumber, packet) : [];
    },

    /** UNVERIFIED: `POST generateLoadSheet` with comma-separated `cn_numbers` (Leopards collects load-sheeted parcels). */
    async requestPickup(request) {
      const body = ensure(await post("generateLoadSheet", { cn_numbers: request.trackingNumbers.join(",") }), "schedule a pickup");
      return { reference: str(body.load_sheet_id) || null, scheduledFor: null };
    },

    /** UNVERIFIED: shipper advice "re-attempt" for a "Ready for Return" parcel. */
    async requestReattempt(trackingNumber, note) {
      ensure(await post("updateShipperAdvice", { cn_number: trackingNumber, shipper_advice: "RA", remarks: note || "Please re-attempt delivery" }), "request a re-attempt");
      return { method: "api" as const, instructions: null };
    },

    /** UNVERIFIED: webhook body `{ cn_number | track_number, status, activity_date? }` (single or `data[]`). */
    parseWebhook(body) {
      const root = asRecord(body);
      const list = Array.isArray(root.data) ? asArray(root.data) : [root];
      return list.flatMap((item) => {
        const e = asRecord(item);
        const trackingNumber = str(e.cn_number) || str(e.track_number);
        const raw = str(e.status) || str(e.booked_packet_status);
        const status = mapStatusText(raw);
        if (!trackingNumber || !status) return [];
        return [{ trackingNumber, status, rawStatus: raw, code: null, at: parseCourierDate(e.activity_date ?? e.status_date), location: null, description: str(e.reason) || null }];
      });
    },
  };
}
