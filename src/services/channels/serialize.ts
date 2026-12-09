import type { ChannelType } from "@/constants/channels";
import type { ChannelDTO } from "@/lib/channels/dto";
import type { IChannel } from "@/models/Channel";

const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);

/** Never includes the access token. A missing channel is shown as "disconnected". */
export function toChannelDTO(type: ChannelType, c: IChannel | null): ChannelDTO {
  if (!c) {
    return {
      type,
      provider: "mock",
      status: "disconnected",
      isDemo: false,
      displayName: null,
      externalAccountId: null,
      businessAccountId: null,
      hasToken: false,
      agentEnabled: true,
      lastError: null,
      connectedAt: null,
      disconnectedAt: null,
      lastInboundAt: null,
      lastOutboundAt: null,
    };
  }
  return {
    type: c.type,
    provider: c.provider,
    status: c.status,
    isDemo: c.provider !== "meta",
    displayName: c.displayName ?? null,
    externalAccountId: c.externalAccountId ?? null,
    businessAccountId: c.businessAccountId ?? null,
    hasToken: Boolean(c.accessTokenEncrypted),
    agentEnabled: c.agentEnabled,
    lastError: c.lastError ? { message: c.lastError.message, at: new Date(c.lastError.at).toISOString(), code: c.lastError.code ?? null } : null,
    connectedAt: iso(c.connectedAt),
    disconnectedAt: iso(c.disconnectedAt),
    lastInboundAt: iso(c.lastInboundAt),
    lastOutboundAt: iso(c.lastOutboundAt),
  };
}
