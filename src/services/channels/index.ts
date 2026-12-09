/**
 * Channel management: connect (Meta credentials or demo mode), test, test message, agent on/off,
 * disconnect, and the dev-only inbound simulator.
 */
import { randomUUID } from "node:crypto";

import { Types } from "mongoose";

import { CHANNEL_LABELS, CHANNEL_TYPES, type ChannelType } from "@/constants/channels";
import { HttpError, conflict, notFound } from "@/lib/api/errors";
import { ChannelSendError, getAdapter, isMetaConfigured, isSimulatorEnabled, type InboundMessageEvent } from "@/lib/channels";
import { graphVersion, metaVerifyToken, publicBaseUrl } from "@/lib/channels/config";
import type { ChannelDTO, ChannelsOverviewDTO } from "@/lib/channels/dto";
import { encrypt } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import Channel, { type IChannel } from "@/models/Channel";
import Conversation, { type IConversation } from "@/models/Conversation";
import type { IMessage } from "@/models/Message";
import User from "@/models/User";
import type { ConnectInput, SimulateInput } from "@/validators/channels";

import { receiveMessage, type ReceiveResult } from "./inbound";
import { credentialsOf, loadChannel, sendOutbound } from "./outbound";
import { toChannelDTO } from "./serialize";

export { toChannelDTO } from "./serialize";

type Oid = Types.ObjectId | string;
const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);

/** Meta's sample template, approved on every WhatsApp Business Account (used for test messages). */
export const WHATSAPP_TEST_TEMPLATE = { name: "hello_world", language: "en_US" } as const;

export function webhookUrls(origin?: string | null): Record<ChannelType, string> {
  const base = publicBaseUrl(origin);
  return { whatsapp: `${base}/api/webhooks/whatsapp`, instagram: `${base}/api/webhooks/instagram` };
}

export async function getChannelsOverview(sellerId: Oid, origin?: string | null): Promise<ChannelsOverviewDTO> {
  await connectDB();
  const docs = await Channel.find({ sellerId: oid(sellerId) }).select("+accessTokenEncrypted").lean<IChannel[]>();
  const configured = isMetaConfigured();
  return {
    channels: CHANNEL_TYPES.map((type) => toChannelDTO(type, docs.find((d) => d.type === type) ?? null)),
    setup: {
      metaConfigured: configured,
      graphVersion: graphVersion(),
      webhookUrls: webhookUrls(origin),
      verifyToken: configured ? metaVerifyToken() : null,
      simulatorEnabled: isSimulatorEnabled(),
    },
  };
}

export async function getChannel(sellerId: Oid, type: ChannelType): Promise<ChannelDTO> {
  return toChannelDTO(type, await loadChannel(sellerId, type));
}

async function requireChannel(sellerId: Oid, type: ChannelType): Promise<IChannel> {
  const channel = await loadChannel(sellerId, type);
  if (!channel) throw notFound(`${CHANNEL_LABELS[type]} isn't connected yet`);
  return channel;
}

async function recordTest(channel: IChannel, now: Date): Promise<{ ok: boolean; message: string }> {
  try {
    const info = await getAdapter(channel.type, channel.provider).testConnection(credentialsOf(channel));
    await Channel.updateOne(
      { _id: channel._id },
      { $set: { status: "connected", lastError: null, ...(info.displayName ? { displayName: info.displayName } : {}) } }
    );
    return { ok: true, message: `${CHANNEL_LABELS[channel.type]} is working${info.displayName ? ` (${info.displayName})` : ""}` };
  } catch (error) {
    const err = error instanceof ChannelSendError ? error : new ChannelSendError(error instanceof Error ? error.message : "Connection test failed");
    await Channel.updateOne({ _id: channel._id }, { $set: { status: "error", lastError: { message: err.message.slice(0, 500), at: now, code: err.code } } });
    return { ok: false, message: err.message };
  }
}

/** Connects (or reconnects) a channel. Meta credentials are tested right away; a failed test leaves the channel in "error". */
export async function connectChannel(sellerId: Oid, type: ChannelType, input: ConnectInput, now = new Date()): Promise<{ channel: ChannelDTO; test: { ok: boolean; message: string } }> {
  await connectDB();
  const seller = oid(sellerId);
  const base = { status: "connected", connectedAt: now, disconnectedAt: null, lastError: null };

  if (input.mode === "demo") {
    const user = await User.findById(seller).select("businessName").lean<{ businessName?: string }>();
    const displayName = type === "whatsapp" ? "Demo number" : `@${(user?.businessName || "demo_shop").toLowerCase().replace(/[^a-z0-9_.]+/g, "_").slice(0, 28)}`;
    await Channel.updateOne(
      { sellerId: seller, type },
      {
        $set: { ...base, provider: "mock", externalAccountId: null, businessAccountId: null, accessTokenEncrypted: null, tokenExpiresAt: null, displayName },
        $setOnInsert: { agentEnabled: true },
      },
      { upsert: true }
    );
    return { channel: await getChannel(seller, type), test: { ok: true, message: `${CHANNEL_LABELS[type]} demo mode is on` } };
  }

  if (!isMetaConfigured()) {
    throw new HttpError(409, `Real ${CHANNEL_LABELS[type]} connections aren't set up on this server yet. Use demo mode for now.`, { code: "META_NOT_CONFIGURED" });
  }
  const taken = await Channel.exists({ type, externalAccountId: input.accountId, sellerId: { $ne: seller }, status: { $ne: "disconnected" } });
  if (taken) {
    throw new HttpError(409, `This ${CHANNEL_LABELS[type]} account is already connected to another Karobar.shop store.`, {
      code: "ACCOUNT_IN_USE",
      errors: { accountId: ["Already connected to another store"] },
    });
  }

  await Channel.updateOne(
    { sellerId: seller, type },
    {
      $set: {
        ...base,
        provider: "meta",
        externalAccountId: input.accountId,
        businessAccountId: "businessAccountId" in input ? input.businessAccountId : null,
        accessTokenEncrypted: encrypt(input.accessToken),
        displayName: null,
      },
      $setOnInsert: { agentEnabled: true },
    },
    { upsert: true }
  );
  const test = await recordTest(await requireChannel(seller, type), now);
  return { channel: await getChannel(seller, type), test };
}

export async function testChannel(sellerId: Oid, type: ChannelType, now = new Date()) {
  const channel = await requireChannel(sellerId, type);
  if (channel.status === "disconnected") throw conflict(`${CHANNEL_LABELS[type]} is disconnected. Connect it first.`, "CHANNEL_DISCONNECTED");
  const test = await recordTest(channel, now);
  return { channel: await getChannel(sellerId, type), test };
}

export async function setAgentEnabled(sellerId: Oid, type: ChannelType, agentEnabled: boolean): Promise<ChannelDTO> {
  await requireChannel(sellerId, type);
  await Channel.updateOne({ sellerId: oid(sellerId), type }, { $set: { agentEnabled } });
  return getChannel(sellerId, type);
}

/**
 * Disconnects a channel. Conversations stay; open ones are handed to the seller, and nothing can be
 * sent until the channel is connected again. The access token is deleted.
 */
export async function disconnectChannel(sellerId: Oid, type: ChannelType, now = new Date()): Promise<{ channel: ChannelDTO; handedOff: number }> {
  await requireChannel(sellerId, type);
  await Channel.updateOne(
    { sellerId: oid(sellerId), type },
    { $set: { status: "disconnected", disconnectedAt: now, accessTokenEncrypted: null, tokenExpiresAt: null, lastError: null } }
  );
  const res = await Conversation.updateMany(
    { sellerId: oid(sellerId), channelType: type, status: "open", handoff: false },
    { $set: { handoff: true, handoffReason: "channel_disconnected", handoffAt: now } }
  );
  return { channel: await getChannel(sellerId, type), handedOff: res.modifiedCount };
}

/** Customer handle from what the seller typed: a phone number (WhatsApp) or an Instagram-scoped id. */
export function handleFromInput(type: ChannelType, raw: string): string {
  const value = raw.trim();
  if (type === "whatsapp") {
    const phone = normalizePhone(value);
    if (!phone) throw new HttpError(400, "Enter a valid phone number, e.g. 0300 1234567", { code: "VALIDATION_ERROR", errors: { to: ["Enter a valid phone number"] } });
    return phone;
  }
  if (!/^[A-Za-z0-9_.-]{3,64}$/.test(value)) {
    throw new HttpError(400, "Enter the customer's Instagram ID", { code: "VALIDATION_ERROR", errors: { to: ["Enter the customer's Instagram ID"] } });
  }
  return value;
}

async function conversationFor(sellerId: Types.ObjectId, channel: IChannel, handle: string, name?: string | null): Promise<IConversation> {
  return (await Conversation.findOneAndUpdate(
    { sellerId, channelType: channel.type, customerHandle: handle },
    { $setOnInsert: { status: "open", handoff: false, unreadCount: 0, orderIds: [], customerName: name ?? null }, $set: { channelId: channel._id } },
    { upsert: true, returnDocument: "after" }
  ).lean<IConversation>())!;
}

/**
 * Sends a test message. WhatsApp uses Meta's `hello_world` template (free-form text isn't allowed
 * to someone who hasn't messaged you in the last 24 hours); Instagram sends plain text.
 * The message appears in the Inbox like any other.
 */
export async function sendTestMessage(sellerId: Oid, userId: Oid, type: ChannelType, to: string, now = new Date()): Promise<{ message: IMessage; conversationId: string }> {
  const channel = await requireChannel(sellerId, type);
  if (channel.status === "disconnected") throw conflict(`${CHANNEL_LABELS[type]} is disconnected. Connect it first.`, "CHANNEL_DISCONNECTED");
  const handle = handleFromInput(type, to);
  const conversation = await conversationFor(oid(sellerId), channel, handle);
  const message = await sendOutbound({
    sellerId,
    conversation,
    content: type === "whatsapp" ? { type: "template", name: WHATSAPP_TEST_TEMPLATE.name, language: WHATSAPP_TEST_TEMPLATE.language, params: [] } : { type: "text", text: "Hello! This is a test message from Karobar.shop." },
    sender: "seller",
    senderUserId: userId,
    now,
  });
  return { message, conversationId: conversation._id.toString() };
}

/** Dev-only: a customer message arriving on a demo channel, through the real inbound pipeline. */
export async function simulateInbound(sellerId: Oid, type: ChannelType, input: SimulateInput, now = new Date()): Promise<ReceiveResult> {
  if (!isSimulatorEnabled()) throw notFound();
  const channel = await requireChannel(sellerId, type);
  if (channel.provider === "meta") throw conflict("The simulator only works on channels in demo mode", "NOT_DEMO");
  if (channel.status === "disconnected") throw conflict(`${CHANNEL_LABELS[type]} is disconnected. Connect demo mode first.`, "CHANNEL_DISCONNECTED");
  const from = handleFromInput(type, type === "whatsapp" ? input.from : input.from.replace(/^@/, ""));

  const base = { kind: "message" as const, channelType: type, accountId: channel.externalAccountId ?? "demo", externalId: `sim.${randomUUID()}`, from, fromName: input.name || null, timestamp: now };
  let ev: InboundMessageEvent;
  switch (input.kind) {
    case "location":
      ev = { ...base, message: { type: "location", latitude: 31.5204, longitude: 74.3587, name: "Liberty Market", address: "Gulberg III, Lahore" }, stored: { type: "location", text: "Liberty Market", location: { lat: 31.5204, lng: 74.3587, label: "Liberty Market", address: "Gulberg III, Lahore" } } };
      break;
    case "image":
      ev = { ...base, message: { type: "image", caption: input.text || null, mimeType: "image/jpeg" }, stored: { type: "image", text: input.text || null, media: { mimeType: "image/jpeg", caption: input.text || null } } };
      break;
    case "voice":
      ev = { ...base, message: { type: "audio", caption: null, mimeType: "audio/ogg" }, stored: { type: "audio", media: { mimeType: "audio/ogg" } } };
      break;
    default:
      ev = { ...base, message: { type: "text", text: input.text ?? "" }, stored: { type: "text", text: input.text ?? "" } };
  }
  return receiveMessage(channel, ev, now);
}
