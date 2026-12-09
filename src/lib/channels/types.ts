/**
 * Channel adapter interface. Each provider (Meta WhatsApp Cloud API, Instagram messaging,
 * the mock provider) implements it. Adapters are stateless: credentials come in with every call.
 *
 * No "next/*" imports here so the adapters can move into a separate service later.
 */
import type { InboundMessage, OutboundMessage } from "@/lib/agent/engine";
import type { ChannelType, MessageType } from "@/constants/channels";

export type ChannelProvider = "meta" | "mock";

/** What an adapter needs to talk to the provider for one seller's channel. */
export interface ChannelCredentials {
  type: ChannelType;
  provider: ChannelProvider;
  /** WhatsApp phone_number_id / Instagram professional account id. */
  externalAccountId: string | null;
  /** Decrypted access token (Meta only). */
  accessToken: string | null;
}

/** The parts of an inbound message we store on the Message document. */
export interface StoredInbound {
  type: MessageType;
  text?: string | null;
  media?: { url?: string | null; mimeType?: string | null; caption?: string | null; providerMediaId?: string | null } | null;
  location?: { lat: number; lng: number; label?: string; address?: string } | null;
}

export interface InboundMessageEvent {
  kind: "message";
  channelType: ChannelType;
  /** Routes the event to a seller: Channel.externalAccountId. */
  accountId: string;
  /** Provider message id (wamid / mid). */
  externalId: string;
  /** Customer handle: E.164 phone for WhatsApp (or a business-scoped id), IGSID for Instagram. */
  from: string;
  fromName?: string | null;
  timestamp: Date;
  /** Normalized message for the agent engine. */
  message: InboundMessage;
  stored: StoredInbound;
}

export type DeliveryStatus = "sent" | "delivered" | "read" | "failed";

export interface StatusEvent {
  kind: "status";
  channelType: ChannelType;
  accountId: string;
  /** Provider id of our outbound message. */
  externalId: string;
  status: DeliveryStatus;
  timestamp: Date;
  /** Customer handle, when the provider includes it. */
  recipient?: string | null;
  error?: { message: string; code?: string | null } | null;
}

export type InboundEvent = InboundMessageEvent | StatusEvent;

export interface SendResult {
  /** Provider message id (used to match delivery statuses). */
  externalId: string | null;
}

export interface ConnectionInfo {
  /** Phone number or @handle to show in the UI. */
  displayName: string | null;
}

/** A failed provider call. `retryable` drives the outbound retry/backoff. */
export class ChannelSendError extends Error {
  readonly code: string | null;
  readonly retryable: boolean;
  /** The provider rejected the credentials (expired/invalid token, missing permission). */
  readonly authError: boolean;
  /** Seconds to wait before retrying (rate limits). */
  readonly retryAfterSeconds: number | null;

  constructor(message: string, options: { code?: string | null; retryable?: boolean; authError?: boolean; retryAfterSeconds?: number | null } = {}) {
    super(message);
    this.name = "ChannelSendError";
    this.code = options.code ?? null;
    this.retryable = options.retryable ?? false;
    this.authError = options.authError ?? false;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
  }
}

export type HeaderBag = Headers | Record<string, string | null | undefined>;

export interface WebhookVerifyQuery {
  mode: string | null;
  token: string | null;
  challenge: string | null;
}

export interface ChannelAdapter {
  readonly type: ChannelType;
  readonly provider: ChannelProvider;
  /** Meta's GET handshake: returns the challenge to echo, or null to refuse. */
  verifyWebhook?(query: WebhookVerifyQuery): string | null;
  /** Checks the webhook signature over the raw request body. */
  verifySignature(rawBody: string | Uint8Array, headers: HeaderBag): boolean;
  /** Turns a webhook body into messages and delivery/read statuses. Unknown parts are skipped. */
  parseWebhook(body: unknown): InboundEvent[];
  sendText(channel: ChannelCredentials, to: string, text: string): Promise<SendResult>;
  sendTemplate(channel: ChannelCredentials, to: string, template: Extract<OutboundMessage, { type: "template" }>): Promise<SendResult>;
  /** Checks the credentials work. Throws ChannelSendError when they don't. */
  testConnection(channel: ChannelCredentials): Promise<ConnectionInfo>;
}
