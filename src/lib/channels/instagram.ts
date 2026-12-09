/**
 * Instagram messaging adapter (Instagram Graph API / Messenger Platform).
 * Webhook payloads: `object: "instagram"`, `entry[].id` = the Instagram professional account id,
 * `entry[].messaging[]` with `sender.id` (IGSID), `recipient.id`, `timestamp` (ms) and `message`
 * (`mid`, `text`, `attachments[]`, `is_echo`) or `read` (`mid`) or `postback`.
 */
import type { InboundMessage } from "@/lib/agent/engine";

import { metaAppSecret, metaVerifyToken } from "./config";
import { graphFetch, GRAPH_HOST } from "./graph";
import { verifyMetaSignature, verifyMetaWebhook } from "./signature";
import { ChannelSendError, type ChannelAdapter, type ChannelCredentials, type InboundEvent, type StoredInbound } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any -- webhook JSON is untyped; every field is checked before use. */

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

const ATTACHMENT_TYPES: Record<string, "image" | "video" | "audio" | "document"> = { image: "image", video: "video", audio: "audio", file: "document" };

function parseAttachment(att: any): { message: InboundMessage; stored: StoredInbound } {
  const type = str(att?.type) ?? "";
  const url = str(att?.payload?.url);
  const mapped = ATTACHMENT_TYPES[type];
  if (mapped) return { message: { type: mapped, caption: null, mimeType: null }, stored: { type: mapped, media: { url } } };
  const coords = att?.payload?.coordinates;
  if (type === "location" && typeof coords?.lat === "number" && typeof coords?.long === "number") {
    return { message: { type: "location", latitude: coords.lat, longitude: coords.long }, stored: { type: "location", location: { lat: coords.lat, lng: coords.long } } };
  }
  // share, story_mention, ig_reel, reel…: links only.
  const label = type === "story_mention" ? "Mentioned you in a story" : type ? "Shared a post" : null;
  return { message: { type: "unsupported" }, stored: { type: "unsupported", text: label, media: url ? { url } : null } };
}

function parseMessaging(accountId: string, ev: any, events: InboundEvent[]) {
  const sender = str(ev?.sender?.id);
  const timestamp = typeof ev?.timestamp === "number" ? new Date(ev.timestamp) : new Date();

  if (ev?.message) {
    const m = ev.message;
    // Echoes are messages the business itself sent; we already store our own sends.
    if (m.is_echo || !sender || sender === accountId) return;
    const mid = str(m.mid);
    if (!mid) return;
    const text = str(m.text);
    const attachments: any[] = Array.isArray(m.attachments) ? m.attachments : [];
    const parsed = text ? { message: { type: "text" as const, text }, stored: { type: "text" as const, text } } : attachments.length ? parseAttachment(attachments[0]) : null;
    if (!parsed) return;
    events.push({ kind: "message", channelType: "instagram", accountId, externalId: mid, from: sender, fromName: null, timestamp, ...parsed });
    return;
  }

  if (ev?.postback && sender && sender !== accountId) {
    const mid = str(ev.postback.mid);
    const title = str(ev.postback.title) ?? str(ev.postback.payload) ?? "";
    if (!mid) return;
    events.push({ kind: "message", channelType: "instagram", accountId, externalId: mid, from: sender, fromName: null, timestamp, message: { type: "text", text: title }, stored: { type: "interactive", text: title } });
    return;
  }

  if (ev?.read && sender) {
    const mid = str(ev.read.mid);
    if (mid) events.push({ kind: "status", channelType: "instagram", accountId, externalId: mid, status: "read", timestamp, recipient: sender });
  }
}

export function parseInstagramWebhook(body: unknown): InboundEvent[] {
  const root = body as any;
  if (root?.object !== "instagram" || !Array.isArray(root.entry)) return [];
  const events: InboundEvent[] = [];
  for (const entry of root.entry) {
    const accountId = str(entry?.id);
    if (!accountId) continue;
    for (const ev of Array.isArray(entry.messaging) ? entry.messaging : []) parseMessaging(accountId, ev, events);
    // Some apps receive messages under `changes[]` (field "messages") with the same event shape.
    for (const change of Array.isArray(entry.changes) ? entry.changes : []) {
      if (change?.field === "messages" && change.value) parseMessaging(accountId, change.value, events);
    }
  }
  return events;
}

/**
 * Where to send. Kept in one place because Meta documents two flavours:
 * - Instagram API with Facebook Login (Page access token): `POST graph.facebook.com/{v}/me/messages`
 *   (`me` = the Page linked to the Instagram account; `/{page-id}/messages` is equivalent).
 * - Instagram API with Instagram Login (Instagram user token, starts with "IG"):
 *   `POST graph.instagram.com/{v}/{ig-id}/messages`.
 * Body for both: `{ recipient: { id: IGSID }, message: { text } }` → `{ recipient_id, message_id }`.
 */
export function instagramEndpoint(channel: ChannelCredentials): { host: string; sendPath: string; profilePath: string } {
  const igLogin = Boolean(channel.accessToken?.startsWith("IG"));
  if (igLogin) return { host: "https://graph.instagram.com", sendPath: `/${encodeURIComponent(channel.externalAccountId ?? "me")}/messages`, profilePath: "/me" };
  return { host: GRAPH_HOST, sendPath: "/me/messages", profilePath: `/${encodeURIComponent(channel.externalAccountId ?? "")}` };
}

export const instagramAdapter: ChannelAdapter = {
  type: "instagram",
  provider: "meta",

  verifyWebhook: (query) => verifyMetaWebhook(query, metaVerifyToken()),
  verifySignature: (rawBody, headers) => verifyMetaSignature(rawBody, headers, metaAppSecret()),
  parseWebhook: parseInstagramWebhook,

  async sendText(channel, to, text) {
    const { host, sendPath } = instagramEndpoint(channel);
    const res = await graphFetch<{ message_id?: string }>({ host, path: sendPath, accessToken: channel.accessToken, body: { recipient: { id: to }, message: { text } } });
    return { externalId: res.message_id ?? null };
  },

  async sendTemplate() {
    throw new ChannelSendError("Instagram doesn't use message templates. Send a normal message instead.", { code: "TEMPLATE_UNSUPPORTED" });
  },

  async testConnection(channel) {
    const { host, profilePath } = instagramEndpoint(channel);
    const info = await graphFetch<{ username?: string; name?: string }>({ host, path: profilePath, accessToken: channel.accessToken, query: { fields: "username,name" } });
    return { displayName: info.username ? `@${info.username}` : (info.name ?? null) };
  },
};
