import { WHATSAPP_WINDOW_HOURS, type ChannelType } from "@/constants/channels";

const WINDOW_MS = WHATSAPP_WINDOW_HOURS * 60 * 60 * 1000;

type WindowConv = { channelType: ChannelType; lastInboundAt?: Date | string | null };

/** WhatsApp only: free-form messages are allowed until 24h after the customer's last message. */
export function windowClosesAt(conv: WindowConv): Date | null {
  if (conv.channelType !== "whatsapp" || !conv.lastInboundAt) return null;
  return new Date(new Date(conv.lastInboundAt).getTime() + WINDOW_MS);
}

/** Whether a free-form (non-template) message may be sent now. Always true outside WhatsApp. */
export function canSendFreeForm(conv: WindowConv, now = new Date()): boolean {
  if (conv.channelType !== "whatsapp") return true;
  const closes = windowClosesAt(conv);
  return closes !== null && now.getTime() < closes.getTime();
}
