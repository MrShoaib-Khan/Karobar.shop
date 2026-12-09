import { afterEach, describe, expect, it, vi } from "vitest";

import { graphError } from "./graph";
import { instagramAdapter, instagramEndpoint, parseInstagramWebhook } from "./instagram";
import { createMockAdapter } from "./mock";
import { signMetaPayload, verifyMetaSignature, verifyMetaWebhook } from "./signature";
import type { InboundMessageEvent, StatusEvent } from "./types";
import { parseWhatsAppWebhook, whatsappAdapter } from "./whatsapp";

const SECRET = "app-secret-123";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function waPayload(messages: unknown[] = [], statuses: unknown[] = [], phoneNumberId = "1111") {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "WABA1",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { display_phone_number: "923001112222", phone_number_id: phoneNumberId },
              contacts: [{ profile: { name: "Ayesha" }, wa_id: "923001234567" }],
              messages,
              statuses,
            },
          },
        ],
      },
    ],
  };
}

const waMsg = (type: string, body: Record<string, unknown>, id = `wamid.${type}`) => ({ from: "923001234567", id, timestamp: "1765000000", type, ...body });

describe("Meta signature", () => {
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [], note: "Salaam — آپ" });

  it("accepts a valid X-Hub-Signature-256", () => {
    const sig = signMetaPayload(body, SECRET);
    expect(verifyMetaSignature(body, { "X-Hub-Signature-256": sig }, SECRET)).toBe(true);
    expect(verifyMetaSignature(Buffer.from(body), new Headers({ "x-hub-signature-256": sig }), SECRET)).toBe(true);
  });

  it("rejects an invalid, tampered or missing signature, and a missing secret", () => {
    const sig = signMetaPayload(body, SECRET);
    expect(verifyMetaSignature(body + " ", { "x-hub-signature-256": sig }, SECRET)).toBe(false);
    expect(verifyMetaSignature(body, { "x-hub-signature-256": signMetaPayload(body, "other") }, SECRET)).toBe(false);
    expect(verifyMetaSignature(body, { "x-hub-signature-256": "sha256=abc" }, SECRET)).toBe(false);
    expect(verifyMetaSignature(body, {}, SECRET)).toBe(false);
    expect(verifyMetaSignature(body, { "x-hub-signature-256": sig }, null)).toBe(false);
  });
});

describe("webhook verification handshake", () => {
  it("echoes the challenge only for the right token", () => {
    expect(verifyMetaWebhook({ mode: "subscribe", token: "tok", challenge: "42" }, "tok")).toBe("42");
    expect(verifyMetaWebhook({ mode: "subscribe", token: "nope", challenge: "42" }, "tok")).toBeNull();
    expect(verifyMetaWebhook({ mode: "unsubscribe", token: "tok", challenge: "42" }, "tok")).toBeNull();
    expect(verifyMetaWebhook({ mode: "subscribe", token: "tok", challenge: "42" }, null)).toBeNull();
  });
});

describe("WhatsApp webhook parsing", () => {
  it("parses every message type", () => {
    const events = parseWhatsAppWebhook(
      waPayload([
        waMsg("text", { text: { body: "Lawn suit price?" } }),
        waMsg("image", { image: { id: "MEDIA1", mime_type: "image/jpeg", caption: "This one" } }),
        waMsg("audio", { audio: { id: "MEDIA2", mime_type: "audio/ogg; codecs=opus", voice: true } }),
        waMsg("video", { video: { id: "MEDIA3", mime_type: "video/mp4" } }),
        waMsg("document", { document: { id: "MEDIA4", mime_type: "application/pdf", filename: "list.pdf" } }),
        waMsg("sticker", { sticker: { id: "MEDIA5", mime_type: "image/webp", animated: false } }),
        waMsg("location", { location: { latitude: 31.52, longitude: 74.35, name: "Home", address: "Gulberg, Lahore" } }),
        waMsg("interactive", { interactive: { type: "button_reply", button_reply: { id: "yes", title: "Yes, confirm" } } }, "wamid.btn"),
        waMsg("interactive", { interactive: { type: "list_reply", list_reply: { id: "m", title: "Medium", description: "M size" } } }, "wamid.list"),
        waMsg("button", { button: { text: "Track order", payload: "TRACK" } }),
        waMsg("reaction", { reaction: { message_id: "wamid.x", emoji: "👍" } }),
        waMsg("unsupported", { errors: [{ code: 131051, title: "Message type unknown" }] }),
      ])
    ) as InboundMessageEvent[];

    expect(events.every((e) => e.kind === "message" && e.accountId === "1111" && e.channelType === "whatsapp")).toBe(true);
    expect(events[0]).toMatchObject({ externalId: "wamid.text", from: "+923001234567", fromName: "Ayesha", message: { type: "text", text: "Lawn suit price?" }, stored: { type: "text" } });
    expect(events[0].timestamp.toISOString()).toBe(new Date(1765000000 * 1000).toISOString());
    expect(events[1]).toMatchObject({ message: { type: "image", caption: "This one", mimeType: "image/jpeg" }, stored: { type: "image", media: { providerMediaId: "MEDIA1" } } });
    expect(events[2].message).toMatchObject({ type: "audio" });
    expect(events[3].message).toMatchObject({ type: "video" });
    expect(events[4]).toMatchObject({ message: { type: "document" }, stored: { text: "list.pdf" } });
    expect(events[5]).toMatchObject({ message: { type: "sticker" }, stored: { type: "sticker" } });
    expect(events[6]).toMatchObject({ message: { type: "location", latitude: 31.52, longitude: 74.35, name: "Home", address: "Gulberg, Lahore" }, stored: { location: { lat: 31.52, lng: 74.35 } } });
    expect(events[7]).toMatchObject({ message: { type: "text", text: "Yes, confirm" }, stored: { type: "interactive" } });
    expect(events[8]).toMatchObject({ message: { type: "text", text: "Medium" } });
    expect(events[9]).toMatchObject({ message: { type: "text", text: "Track order" } });
    // reaction skipped; unsupported kept
    expect(events).toHaveLength(11);
    expect(events[10]).toMatchObject({ message: { type: "unsupported" }, stored: { type: "unsupported" } });
  });

  it("parses sent/delivered/read/failed statuses", () => {
    const events = parseWhatsAppWebhook(
      waPayload(
        [],
        [
          { id: "wamid.out1", status: "sent", timestamp: "1765000001", recipient_id: "923001234567" },
          { id: "wamid.out1", status: "delivered", timestamp: "1765000002", recipient_id: "923001234567" },
          { id: "wamid.out1", status: "read", timestamp: "1765000003", recipient_id: "923001234567" },
          { id: "wamid.out2", status: "failed", timestamp: "1765000004", recipient_id: "923001234567", errors: [{ code: 131047, title: "Re-engagement message", error_data: { details: "More than 24 hours" } }] },
          { id: "wamid.out3", status: "deleted", timestamp: "1765000005" },
        ]
      )
    ) as StatusEvent[];
    expect(events.map((e) => e.status)).toEqual(["sent", "delivered", "read", "failed"]);
    expect(events[0]).toMatchObject({ kind: "status", externalId: "wamid.out1", recipient: "+923001234567" });
    expect(events[3].error).toEqual({ message: "Re-engagement message — More than 24 hours", code: "131047" });
  });

  it("ignores other objects and broken payloads", () => {
    expect(parseWhatsAppWebhook({ object: "page", entry: [] })).toEqual([]);
    expect(parseWhatsAppWebhook(null)).toEqual([]);
    expect(parseWhatsAppWebhook({ object: "whatsapp_business_account", entry: [{ changes: [{ value: {} }] }] })).toEqual([]);
  });
});

describe("Instagram webhook parsing", () => {
  const ig = (messaging: unknown[]) => ({ object: "instagram", entry: [{ id: "IG1", time: 1765000000000, messaging }] });

  it("parses text, attachments, postbacks and read receipts; skips echoes", () => {
    const events = parseInstagramWebhook(
      ig([
        { sender: { id: "IGSID1" }, recipient: { id: "IG1" }, timestamp: 1765000000000, message: { mid: "m1", text: "Price?" } },
        { sender: { id: "IGSID1" }, recipient: { id: "IG1" }, timestamp: 1765000000001, message: { mid: "m2", attachments: [{ type: "image", payload: { url: "https://cdn/x.jpg" } }] } },
        { sender: { id: "IGSID1" }, recipient: { id: "IG1" }, timestamp: 1765000000002, message: { mid: "m3", attachments: [{ type: "audio", payload: { url: "https://cdn/a.mp4" } }] } },
        { sender: { id: "IGSID1" }, recipient: { id: "IG1" }, timestamp: 1765000000003, message: { mid: "m4", attachments: [{ type: "share", payload: { url: "https://ig/p/1" } }] } },
        { sender: { id: "IG1" }, recipient: { id: "IGSID1" }, timestamp: 1765000000004, message: { mid: "m5", text: "Our reply", is_echo: true } },
        { sender: { id: "IGSID1" }, recipient: { id: "IG1" }, timestamp: 1765000000005, postback: { mid: "m6", title: "Order now", payload: "ORDER" } },
        { sender: { id: "IGSID1" }, recipient: { id: "IG1" }, timestamp: 1765000000006, read: { mid: "out-1" } },
      ])
    );
    expect(events).toHaveLength(6);
    expect(events[0]).toMatchObject({ kind: "message", channelType: "instagram", accountId: "IG1", externalId: "m1", from: "IGSID1", message: { type: "text", text: "Price?" } });
    expect(events[1]).toMatchObject({ message: { type: "image" }, stored: { media: { url: "https://cdn/x.jpg" } } });
    expect(events[2]).toMatchObject({ message: { type: "audio" } });
    expect(events[3]).toMatchObject({ message: { type: "unsupported" }, stored: { text: "Shared a post" } });
    expect(events[4]).toMatchObject({ externalId: "m6", message: { type: "text", text: "Order now" } });
    expect(events[5]).toMatchObject({ kind: "status", status: "read", externalId: "out-1" });
  });
});

function mockFetch(response: unknown, status = 200) {
  const fn = vi.fn<(url: unknown, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify(response), { status, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

const waCreds = { type: "whatsapp" as const, provider: "meta" as const, externalAccountId: "1111", accessToken: "EAAtoken" };

describe("WhatsApp sending", () => {
  it("sends text to /{phone_number_id}/messages with a Bearer token", async () => {
    vi.stubEnv("META_GRAPH_VERSION", "v99.0");
    const fetchMock = mockFetch({ messaging_product: "whatsapp", contacts: [{ input: "923001234567", wa_id: "923001234567" }], messages: [{ id: "wamid.sent1" }] });
    const res = await whatsappAdapter.sendText(waCreds, "+923001234567", "Assalam o Alaikum");
    expect(res.externalId).toBe("wamid.sent1");
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(String(url)).toBe("https://graph.facebook.com/v99.0/1111/messages");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer EAAtoken");
    expect(JSON.parse(String(init.body))).toEqual({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "923001234567",
      type: "text",
      text: { preview_url: false, body: "Assalam o Alaikum" },
    });
  });

  it("sends templates with body parameters", async () => {
    const fetchMock = mockFetch({ messages: [{ id: "wamid.t" }] });
    await whatsappAdapter.sendTemplate(waCreds, "+923001234567", { type: "template", name: "order_update", language: "en", params: ["KRB-1001"] });
    const body = JSON.parse(String((fetchMock.mock.calls[0] as [URL, RequestInit])[1].body));
    expect(body.template).toEqual({ name: "order_update", language: { code: "en" }, components: [{ type: "body", parameters: [{ type: "text", text: "KRB-1001" }] }] });
  });

  it("maps Graph errors (auth, rate limit, 24h window, server)", async () => {
    mockFetch({ error: { message: "Invalid OAuth access token", type: "OAuthException", code: 190 } }, 401);
    await expect(whatsappAdapter.sendText(waCreds, "+923001234567", "hi")).rejects.toMatchObject({ authError: true, retryable: false });
    expect(graphError(400, { error: { code: 131047, message: "Re-engagement message" } })).toMatchObject({ code: "WINDOW_CLOSED", retryable: false });
    expect(graphError(400, { error: { code: 130429, message: "Rate limit hit" } })).toMatchObject({ retryable: true });
    expect(graphError(503, null)).toMatchObject({ retryable: true });
    expect(graphError(400, { error: { code: 100, message: "Invalid parameter" } })).toMatchObject({ retryable: false, authError: false });
  });

  it("network failures are retryable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))));
    await expect(whatsappAdapter.sendText(waCreds, "+923001234567", "hi")).rejects.toMatchObject({ code: "NETWORK", retryable: true });
  });

  it("tests the connection by reading the phone number", async () => {
    const fetchMock = mockFetch({ display_phone_number: "+92 300 1112222", verified_name: "Hina Bakers", id: "1111" });
    await expect(whatsappAdapter.testConnection(waCreds)).resolves.toEqual({ displayName: "+92 300 1112222" });
    expect(String((fetchMock.mock.calls[0] as [URL])[0])).toContain("/1111?fields=display_phone_number%2Cverified_name");
  });
});

describe("Instagram sending", () => {
  it("uses /me/messages with a Page token and graph.instagram.com/{ig-id}/messages with an Instagram token", async () => {
    const fetchMock = mockFetch({ recipient_id: "IGSID1", message_id: "mid.out" });
    const res = await instagramAdapter.sendText({ type: "instagram", provider: "meta", externalAccountId: "IG1", accessToken: "EAApage" }, "IGSID1", "Hello");
    expect(res.externalId).toBe("mid.out");
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(String(url)).toMatch(/^https:\/\/graph\.facebook\.com\/v[\d.]+\/me\/messages$/);
    expect(JSON.parse(String(init.body))).toEqual({ recipient: { id: "IGSID1" }, message: { text: "Hello" } });
    expect(instagramEndpoint({ type: "instagram", provider: "meta", externalAccountId: "IG1", accessToken: "IGAAx" })).toMatchObject({ host: "https://graph.instagram.com", sendPath: "/IG1/messages" });
  });

  it("refuses templates", async () => {
    await expect(instagramAdapter.sendTemplate(waCreds, "x", { type: "template", name: "a", language: "en", params: [] })).rejects.toMatchObject({ code: "TEMPLATE_UNSUPPORTED" });
  });
});

describe("mock provider", () => {
  it("records sends without network and can simulate a failure", async () => {
    const fetchMock = mockFetch({});
    const mock = createMockAdapter("whatsapp");
    const res = await mock.sendText({ ...waCreds, provider: "mock", accessToken: null }, "+923001234567", "hi");
    expect(res.externalId).toMatch(/^mock\./);
    await expect(mock.sendText({ ...waCreds, provider: "mock" }, "+923001234567", "please #fail")).rejects.toMatchObject({ retryable: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
