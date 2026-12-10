import { afterEach, describe, expect, it, vi } from "vitest";

import { courierWebhookSecret, getCourierAdapter, isCourierLive, mapStatusText, parseCourierWebhook } from "./index";
import { createLeopardsAdapter } from "./leopards";
import { createMockAdapter, nextMockStatus } from "./mock";
import { createPostExAdapter, mapPostExStatus } from "./postex";
import type { BookingRequest } from "./types";

const request: BookingRequest = {
  courier: "postex",
  reference: "KRB-1042",
  shipper: { name: "Ayesha's Boutique", phone: "03001110000", address: "Shop 12, Liberty Market", city: "Lahore" },
  consignee: { name: "Sana Malik", phone: "03001112223", address: "House 5, Street 2, Clifton", city: "Karachi" },
  weightGrams: 800,
  dimensionsCm: { lengthCm: 30, widthCm: 20, heightCm: 10 },
  pieces: 1,
  codAmount: 3000,
  fragile: true,
  contents: "1× Lawn suit",
};

function mockFetch(...responses: unknown[]) {
  const fn = vi.fn(async () => {
    const next = responses.length > 1 ? responses.shift() : responses[0];
    return new Response(JSON.stringify(next), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("status mapping", () => {
  it.each([
    ["Ready for Return", "ready_for_return"],
    ["Undelivered", "ready_for_return"],
    ["Customer Refused", "ready_for_return"],
    ["Being Return", "returning"],
    ["Returned to Shipper", "returned"],
    ["Delivered", "delivered"],
    ["Out for Delivery", "out_for_delivery"],
    ["Assigned to Courier", "out_for_delivery"],
    ["Delivery Attempted - Customer not reachable", "failed_attempt"],
    ["Shipment Picked", "picked_up"],
    ["Pickup Request Sent", "pickup_scheduled"],
    ["Arrived at Station", "in_transit"],
    ["Dispatched", "in_transit"],
    ["At Merchant's Warehouse", "booked"],
    ["Something else entirely", null],
  ])("%s → %s", (text, status) => {
    expect(mapStatusText(text)).toBe(status);
  });

  it("PostEx codes are a fallback for unknown text", () => {
    expect(mapPostExStatus("0005", "")).toBe("delivered");
    expect(mapPostExStatus("0013", null)).toBe("failed_attempt");
    expect(mapPostExStatus("0005", "Returned")).toBe("returned");
  });
});

describe("PostEx client", () => {
  const adapter = createPostExAdapter({ token: "tok-123", baseUrl: "https://api.postex.pk/services/integration/api/order", pickupAddressCode: "PK-1" });

  it("books with the token header and v3 create-order body", async () => {
    const fetch = mockFetch({ statusCode: "200", statusMessage: "ORDER HAS BEEN CREATED", dist: { trackingNumber: "CX-123456", orderStatus: "Unbooked" } });
    const res = await adapter.book(request);
    expect(res.trackingNumber).toBe("CX-123456");
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.postex.pk/services/integration/api/order/v3/create-order");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).token).toBe("tok-123");
    expect(JSON.parse(init.body as string)).toMatchObject({
      orderRefNumber: "KRB-1042",
      invoicePayment: 3000,
      customerName: "Sana Malik",
      customerPhone: "03001112223",
      deliveryAddress: "House 5, Street 2, Clifton",
      cityName: "Karachi",
      items: 1,
      orderType: "Normal",
      pickupAddressCode: "PK-1",
    });
  });

  it("rejections become COURIER_REJECTED", async () => {
    mockFetch({ statusCode: "400", statusMessage: "Invalid city" });
    await expect(adapter.book(request)).rejects.toMatchObject({ code: "COURIER_REJECTED", message: expect.stringContaining("Invalid city") });
  });

  it("HTTP errors become COURIER_ERROR", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("down", { status: 503 })));
    await expect(adapter.track("CX-1")).rejects.toMatchObject({ code: "COURIER_ERROR" });
  });

  it("tracks via GET /v1/track-order/:trackingNumber", async () => {
    const fetch = mockFetch({
      statusCode: "200",
      dist: {
        trackingNumber: "CX-1",
        transactionStatusHistory: [
          { transactionStatusMessage: "At PostEx Warehouse", transactionStatusMessageCode: "0003", modifiedDatetime: "2026-12-01T10:00:00Z" },
          { transactionStatusMessage: "Delivered", transactionStatusMessageCode: "0005", modifiedDatetime: "2026-12-02T10:00:00Z" },
        ],
      },
    });
    const events = await adapter.track("CX-1");
    expect((fetch.mock.calls[0] as unknown as [string])[0]).toBe("https://api.postex.pk/services/integration/api/order/v1/track-order/CX-1");
    expect(events.map((e) => [e.status, e.code])).toEqual([
      ["in_transit", "0003"],
      ["delivered", "0005"],
    ]);
  });

  it("cancels with PUT /v1/cancel-order", async () => {
    const fetch = mockFetch({ statusCode: "200" });
    await adapter.cancel("CX-9");
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/v1\/cancel-order$/);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ trackingNumber: "CX-9" });
  });

  it("re-attempts are manual (merchant dashboard)", async () => {
    expect((await adapter.requestReattempt("CX-1")).method).toBe("manual");
  });
});

describe("Leopards client", () => {
  const adapter = createLeopardsAdapter({ apiKey: "key-1", apiPassword: "pw-1", baseUrl: "https://merchantapi.leopardscourier.com/api" });

  it("books with form-encoded credentials, grams and the destination city id", async () => {
    const fetch = mockFetch({ status: 1, city_list: [{ id: "475", name: "Karachi" }] }, { status: 1, error: 0, track_number: "LE7512345678", slip_link: "https://x/slip.pdf" });
    const res = await adapter.book({ ...request, courier: "leopards" });
    expect(res).toMatchObject({ trackingNumber: "LE7512345678", labelUrl: "https://x/slip.pdf" });
    const [citiesUrl, citiesInit] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(citiesUrl).toBe("https://merchantapi.leopardscourier.com/api/getAllCities/format/json/?api_key=key-1&api_password=pw-1");
    expect(citiesInit.method).toBe("GET");
    const [url, init] = fetch.mock.calls[1] as unknown as [string, RequestInit];
    expect(url).toBe("https://merchantapi.leopardscourier.com/api/bookPacket/format/json/");
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/x-www-form-urlencoded");
    const form = Object.fromEntries(new URLSearchParams(init.body as string));
    expect(form).toMatchObject({
      api_key: "key-1",
      api_password: "pw-1",
      booked_packet_weight: "800",
      booked_packet_vol_weight_l: "30",
      booked_packet_vol_weight_w: "20",
      booked_packet_vol_weight_h: "10",
      booked_packet_no_piece: "1",
      booked_packet_collect_amount: "3000",
      booked_packet_order_id: "KRB-1042",
      origin_city: "self",
      destination_city: "475",
      consignment_name_eng: "Sana Malik",
      consignment_phone: "03001112223",
    });
    expect(form.special_instructions).toContain("FRAGILE");
  });

  it("uses a known city code without calling getAllCities", async () => {
    const fetch = mockFetch({ status: 1, track_number: "LE1" });
    await adapter.book({ ...request, destinationCityCode: "789" });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(new URLSearchParams((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).get("destination_city")).toBe("789");
  });

  it("status 0 is a rejection", async () => {
    mockFetch({ status: 0, error: "Invalid API key" });
    await expect(adapter.track("LE1")).rejects.toMatchObject({ code: "COURIER_REJECTED", message: expect.stringContaining("Invalid API key") });
  });

  it("tracks via trackBookedPacket and reads the billed weight", async () => {
    const fetch = mockFetch({
      status: 1,
      packet_list: [
        {
          track_number: "LE1",
          booked_packet_status: "Ready for Return",
          arrival_dispatch_weight: "1500",
          "Tracking Detail": [
            { Status: "Shipment Picked", Activity_datetime: "2026-12-01 10:00:00" },
            { Status: "Ready for Return", Activity_datetime: "2026-12-03 10:00:00", Reason: "Customer refused" },
          ],
        },
      ],
    });
    const events = await adapter.track("LE1");
    const url = (fetch.mock.calls[0] as unknown as [string])[0];
    expect(url).toContain("/trackBookedPacket/format/json/?");
    expect(new URL(url).searchParams.get("track_numbers")).toBe("LE1");
    expect(events.map((e) => e.status)).toEqual(["picked_up", "ready_for_return"]);
    expect(events[1]).toMatchObject({ description: "Customer refused", billedWeightGrams: 1500 });
  });

  it("re-attempts through the API", async () => {
    const fetch = mockFetch({ status: 1 });
    expect((await adapter.requestReattempt("LE1", "Call first")).method).toBe("api");
    const form = new URLSearchParams((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(form.get("cn_number")).toBe("LE1");
  });
});

describe("registry and mock", () => {
  it("falls back to the mock without keys; TCS / M&P / Trax are never live", () => {
    vi.stubEnv("POSTEX_API_TOKEN", "");
    expect(getCourierAdapter("postex").provider).toBe("mock");
    expect(isCourierLive("postex")).toBe(false);
    vi.stubEnv("POSTEX_API_TOKEN", "abc");
    expect(getCourierAdapter("postex").provider).toBe("postex");
    expect(isCourierLive("postex")).toBe(true);
    expect(getCourierAdapter("postex", "mock").provider).toBe("mock");
    expect(getCourierAdapter("tcs").provider).toBe("mock");
    expect(isCourierLive("tcs")).toBe(false);
  });

  it("NOT_CONFIGURED adapters refuse; their shipments can't silently go to the mock", async () => {
    const adapter = getCourierAdapter("leopards", "leopards");
    expect(adapter.configured).toBe(false);
    await expect(adapter.track("x")).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
  });

  it("mock books test tracking numbers and walks the happy path", async () => {
    const mock = createMockAdapter("leopards");
    expect((await mock.book(request)).trackingNumber).toMatch(/^TEST-LEOPARDS-\d{9}$/);
    expect(nextMockStatus("booked")).toBe("pickup_scheduled");
    expect(nextMockStatus("out_for_delivery")).toBe("delivered");
    expect(nextMockStatus("delivered")).toBeNull();
    expect(await mock.track("T", { bookedAt: new Date() })).toEqual([]);
  });

  it("webhook secrets per courier with a shared fallback", () => {
    vi.stubEnv("COURIER_WEBHOOK_SECRET", "shared");
    vi.stubEnv("COURIER_WEBHOOK_SECRET_LEOPARDS", "leo");
    expect(courierWebhookSecret("leopards")).toBe("leo");
    expect(courierWebhookSecret("tcs")).toBe("shared");
  });

  it("parses courier and generic webhook bodies", () => {
    expect(parseCourierWebhook("leopards", { cn_number: "LE1", status: "Ready for Return" })[0]).toMatchObject({ trackingNumber: "LE1", status: "ready_for_return" });
    expect(parseCourierWebhook("postex", { trackingNumber: "CX1", orderStatus: "Delivered" })[0]).toMatchObject({ status: "delivered" });
    expect(parseCourierWebhook("tcs", { trackingNumber: "T1", status: "picked_up" })[0]).toMatchObject({ status: "picked_up", rawStatus: "Shipment Picked" });
    expect(parseCourierWebhook("tcs", { nothing: true })).toEqual([]);
  });
});
