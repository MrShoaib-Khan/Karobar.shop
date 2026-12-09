/**
 * WhatsApp Cloud API adapter (Meta Graph API).
 * Webhook payloads: `object: "whatsapp_business_account"`, `entry[].changes[].value` with
 * `metadata.phone_number_id`, `contacts[]`, `messages[]` and `statuses[]`.
 * Sending: `POST /{phone_number_id}/messages` with `messaging_product: "whatsapp"`.
 */
import type { InboundMessage, OutboundMessage } from "@/lib/agent/engine";

import { metaAppSecret, metaVerifyToken } from "./config";
import { graphFetch } from "./graph";
import { verifyMetaSignature, verifyMetaWebhook } from "./signature";
import type { ChannelAdapter, ChannelCredentials, InboundEvent, InboundMessageEvent, StatusEvent, StoredInbound } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any -- webhook JSON is untyped; every field is checked before use. */

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

function tsToDate(ts: unknown): Date {
  const n = num(ts);
  return n ? new Date(n * 1000) : new Date();
}

/** wa_id is the phone number in international format without "+". Store it as E.164. */
export function waIdToHandle(waId: string): string {
  const bare = waId.trim().replace(/^\+/, "");
  return /^\d{6,15}$/.test(bare) ? `+${bare}` : waId.trim();
}

/** The `to` field: digits only for phone handles, anything else (business-scoped ids) as-is. */
export function handleToRecipient(handle: string): string {
  return /^\+\d+$/.test(handle) ? handle.slice(1) : handle;
}

const MEDIA_TYPES = ["image", "audio", "video", "document", "sticker"] as const;
type MediaType = (typeof MEDIA_TYPES)[number];

function parseMessage(m: any): { message: InboundMessage; stored: StoredInbound } | null {
  const type = str(m?.type);
  if (type === "text") {
    const text = str(m.text?.body) ?? "";
    return { message: { type: "text", text }, stored: { type: "text", text } };
  }
  if (type && (MEDIA_TYPES as readonly string[]).includes(type)) {
    const media = m[type] ?? {};
    const caption = str(media.caption);
    const mimeType = str(media.mime_type);
    return {
      message: { type: type as MediaType, caption, mimeType },
      stored: { type, text: caption ?? str(media.filename), media: { mimeType, caption, providerMediaId: str(media.id) } } as StoredInbound,
    };
  }
  if (type === "location") {
    const lat = num(m.location?.latitude);
    const lng = num(m.location?.longitude);
    if (lat == null || lng == null) return { message: { type: "unsupported" }, stored: { type: "unsupported", text: "Location" } };
    const name = str(m.location?.name);
    const address = str(m.location?.address);
    return {
      message: { type: "location", latitude: lat, longitude: lng, name, address },
      stored: { type: "location", text: name ?? address, location: { lat, lng, ...(name ? { label: name } : {}), ...(address ? { address } : {}) } },
    };
  }
  if (type === "interactive") {
    const reply = m.interactive?.button_reply ?? m.interactive?.list_reply;
    const title = str(reply?.title) ?? str(reply?.id) ?? "";
    return { message: { type: "text", text: title }, stored: { type: "interactive", text: title } };
  }
  if (type === "button") {
    // Quick-reply button on a template message.
    const title = str(m.button?.text) ?? str(m.button?.payload) ?? "";
    return { message: { type: "text", text: title }, stored: { type: "interactive", text: title } };
  }
  if (type === "reaction") return null; // emoji reactions are not messages to answer
  return { message: { type: "unsupported" }, stored: { type: "unsupported", text: null } };
}

export function parseWhatsAppWebhook(body: unknown): InboundEvent[] {
  const root = body as any;
  if (root?.object !== "whatsapp_business_account" || !Array.isArray(root.entry)) return [];
  const events: InboundEvent[] = [];

  for (const entry of root.entry) {
    for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
      if (change?.field && change.field !== "messages") continue;
      const value = change?.value;
      const accountId = str(value?.metadata?.phone_number_id);
      if (!accountId) continue;
      const contacts: any[] = Array.isArray(value.contacts) ? value.contacts : [];

      for (const m of Array.isArray(value.messages) ? value.messages : []) {
        const externalId = str(m?.id);
        // `from` is the phone number; Meta may omit it for username-only users and send a business-scoped `from_user_id`.
        const fromRaw = str(m?.from) ?? str(m?.from_user_id);
        if (!externalId || !fromRaw) continue;
        const parsed = parseMessage(m);
        if (!parsed) continue;
        const contact = contacts.find((c) => c?.wa_id === m.from || (m.from_user_id && c?.user_id === m.from_user_id)) ?? (contacts.length === 1 ? contacts[0] : null);
        const event: InboundMessageEvent = {
          kind: "message",
          channelType: "whatsapp",
          accountId,
          externalId,
          from: str(m.from) ? waIdToHandle(m.from) : fromRaw,
          fromName: str(contact?.profile?.name),
          timestamp: tsToDate(m.timestamp),
          ...parsed,
        };
        events.push(event);
      }

      for (const s of Array.isArray(value.statuses) ? value.statuses : []) {
        const externalId = str(s?.id);
        const status = str(s?.status);
        if (!externalId || !status || !["sent", "delivered", "read", "failed"].includes(status)) continue;
        const err = Array.isArray(s.errors) ? s.errors[0] : null;
        const event: StatusEvent = {
          kind: "status",
          channelType: "whatsapp",
          accountId,
          externalId,
          status: status as StatusEvent["status"],
          timestamp: tsToDate(s.timestamp),
          recipient: str(s.recipient_id) ? waIdToHandle(s.recipient_id) : str(s.recipient_user_id),
          error: err
            ? {
                message: [str(err.title) ?? str(err.message) ?? "Message failed", str(err.error_data?.details)].filter(Boolean).join(" — "),
                code: err.code != null ? String(err.code) : null,
              }
            : null,
        };
        events.push(event);
      }
    }
  }
  return events;
}

interface WaSendResponse {
  messages?: { id?: string }[];
}

async function send(channel: ChannelCredentials, payload: Record<string, unknown>) {
  const res = await graphFetch<WaSendResponse>({
    path: `/${encodeURIComponent(channel.externalAccountId ?? "")}/messages`,
    accessToken: channel.accessToken,
    body: { messaging_product: "whatsapp", recipient_type: "individual", ...payload },
  });
  return { externalId: res.messages?.[0]?.id ?? null };
}

export const whatsappAdapter: ChannelAdapter = {
  type: "whatsapp",
  provider: "meta",

  verifyWebhook: (query) => verifyMetaWebhook(query, metaVerifyToken()),
  verifySignature: (rawBody, headers) => verifyMetaSignature(rawBody, headers, metaAppSecret()),
  parseWebhook: parseWhatsAppWebhook,

  sendText(channel, to, text) {
    return send(channel, { to: handleToRecipient(to), type: "text", text: { preview_url: false, body: text } });
  },

  sendTemplate(channel, to, template: Extract<OutboundMessage, { type: "template" }>) {
    const components = template.params.length ? [{ type: "body", parameters: template.params.map((text) => ({ type: "text", text })) }] : undefined;
    return send(channel, {
      to: handleToRecipient(to),
      type: "template",
      template: { name: template.name, language: { code: template.language }, ...(components ? { components } : {}) },
    });
  },

  async testConnection(channel) {
    const info = await graphFetch<{ display_phone_number?: string; verified_name?: string }>({
      path: `/${encodeURIComponent(channel.externalAccountId ?? "")}`,
      accessToken: channel.accessToken,
      query: { fields: "display_phone_number,verified_name" },
    });
    return { displayName: info.display_phone_number ?? info.verified_name ?? null };
  },
};
