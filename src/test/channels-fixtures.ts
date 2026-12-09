/** Test fixtures for the channels/inbox tests. */
import { Types } from "mongoose";
import { vi } from "vitest";

import type { ChannelStatus, ChannelType } from "@/constants/channels";
import { signMetaPayload } from "@/lib/channels/signature";
import { encrypt, hashPhone } from "@/lib/crypto";
import Channel from "@/models/Channel";
import Conversation from "@/models/Conversation";
import Customer from "@/models/Customer";
import { makeRequest } from "@/test/helpers";

export const META_SECRET = "test-meta-app-secret";
export const META_VERIFY = "test-verify-token";

export function stubMetaEnv() {
  vi.stubEnv("META_APP_SECRET", META_SECRET);
  vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", META_VERIFY);
}

export async function createChannel(
  sellerId: Types.ObjectId,
  overrides: { type?: ChannelType; provider?: "meta" | "mock"; externalAccountId?: string | null; accessToken?: string | null; agentEnabled?: boolean; status?: ChannelStatus } = {}
) {
  const { type = "whatsapp", provider = "meta", accessToken = provider === "meta" ? "EAAtesttoken" : null, ...rest } = overrides;
  return Channel.create({
    sellerId,
    type,
    provider,
    status: "connected",
    externalAccountId: provider === "meta" ? `${Math.floor(Math.random() * 1e12)}` : null,
    accessTokenEncrypted: accessToken ? encrypt(accessToken) : null,
    connectedAt: new Date(),
    agentEnabled: true,
    ...rest,
  });
}

export async function createConversation(sellerId: Types.ObjectId, overrides: Record<string, unknown> = {}) {
  return Conversation.create({ sellerId, channelType: "whatsapp", customerHandle: "+923001234567", lastInboundAt: new Date(), lastMessageAt: new Date(), ...overrides });
}

export async function createCustomer(sellerId: Types.ObjectId, phone: string, name = "Ayesha Khan") {
  return Customer.create({ sellerId, name, phone: encrypt(phone), phoneHash: hashPhone(phone) });
}

export function waTextPayload(phoneNumberId: string, opts: { id?: string; from?: string; text?: string; timestamp?: Date; name?: string } = {}) {
  const ts = Math.floor((opts.timestamp ?? new Date()).getTime() / 1000);
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "WABA",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { display_phone_number: "923000000000", phone_number_id: phoneNumberId },
              contacts: [{ profile: { name: opts.name ?? "Ayesha" }, wa_id: opts.from ?? "923001234567" }],
              messages: [{ from: opts.from ?? "923001234567", id: opts.id ?? `wamid.${new Types.ObjectId().toString()}`, timestamp: String(ts), type: "text", text: { body: opts.text ?? "Salam, lawn suit available?" } }],
            },
          },
        ],
      },
    ],
  };
}

export function waStatusPayload(phoneNumberId: string, statuses: { id: string; status: string; errors?: unknown[] }[]) {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "WABA",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { phone_number_id: phoneNumberId },
              statuses: statuses.map((s) => ({ ...s, timestamp: String(Math.floor(Date.now() / 1000)), recipient_id: "923001234567" })),
            },
          },
        ],
      },
    ],
  };
}

/** A signed webhook POST, like Meta sends it. */
export function signedWebhook(path: string, payload: unknown, opts: { signature?: string | null } = {}) {
  const raw = JSON.stringify(payload);
  const headers: Record<string, string> = { "content-type": "application/json" };
  const sig = opts.signature === undefined ? signMetaPayload(raw, META_SECRET) : opts.signature;
  if (sig) headers["x-hub-signature-256"] = sig;
  return makeRequest(path, { method: "POST", body: raw, headers });
}

/** fetch stub answering Graph API sends with incrementing ids. */
export function stubGraphFetch(handler?: (url: string, body: unknown) => { status?: number; json: unknown } | undefined) {
  let n = 0;
  const fn = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    const custom = handler?.(url, body);
    if (custom) return new Response(JSON.stringify(custom.json), { status: custom.status ?? 200, headers: { "content-type": "application/json" } });
    n += 1;
    const json = url.includes("/messages") ? (url.includes("whatsapp") || body?.messaging_product ? { messages: [{ id: `wamid.out${n}` }] } : { recipient_id: "x", message_id: `mid.out${n}` }) : { display_phone_number: "+92 300 0000000", username: "shop" };
    return new Response(JSON.stringify(json), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

/** Calls made to `/messages` endpoints. */
export function sendCalls(fetchMock: ReturnType<typeof stubGraphFetch>) {
  return fetchMock.mock.calls.filter((c) => String(c[0]).includes("/messages")).map((c) => JSON.parse(String((c[1] as RequestInit).body)));
}
