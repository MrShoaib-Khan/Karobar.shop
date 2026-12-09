import type { ChannelType } from "@/constants/channels";

import { instagramAdapter } from "./instagram";
import { createMockAdapter } from "./mock";
import type { ChannelAdapter, ChannelProvider } from "./types";
import { whatsappAdapter } from "./whatsapp";

export * from "./types";
export { isMetaConfigured, isSimulatorEnabled, graphVersion, metaVerifyToken } from "./config";

const mocks: Record<ChannelType, ChannelAdapter> = { whatsapp: createMockAdapter("whatsapp"), instagram: createMockAdapter("instagram") };
const meta: Record<ChannelType, ChannelAdapter> = { whatsapp: whatsappAdapter, instagram: instagramAdapter };

/** The adapter for a channel type + provider. Unknown providers fall back to the mock. */
export function getAdapter(type: ChannelType, provider: ChannelProvider | string | null | undefined): ChannelAdapter {
  return provider === "meta" ? meta[type] : mocks[type];
}

/** The Meta adapter for a webhook route (signature check + parsing). */
export function getWebhookAdapter(type: ChannelType): ChannelAdapter {
  return meta[type];
}
