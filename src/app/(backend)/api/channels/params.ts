import type { ChannelType } from "@/constants/channels";
import { notFound } from "@/lib/api";
import { channelTypeSchema } from "@/validators/channels";

export type ChannelParams = { type: string };

export async function channelTypeParam(params: Promise<ChannelParams>): Promise<ChannelType> {
  const parsed = channelTypeSchema.safeParse((await params).type);
  if (!parsed.success) throw notFound("Channel not found");
  return parsed.data;
}
