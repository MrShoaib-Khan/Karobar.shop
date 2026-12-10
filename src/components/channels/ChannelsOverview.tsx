"use client";

import { AlertTriangle, ArrowRight, Inbox } from "lucide-react";
import Link from "next/link";

import { ButtonLink, Card, ErrorState, PageHeader, SkeletonText, useToast } from "@/components/ui";
import type { ChannelDTO } from "@/lib/channels/dto";
import { formatDateTime } from "@/services/orders/format";

import { CHANNEL_COPY, ChannelIcon, ChannelStatus, Toggle } from "./bits";
import { useChannels, useSetAgent } from "./hooks";

function ChannelCard({ channel }: { channel: ChannelDTO }) {
  const toast = useToast();
  const setAgent = useSetAgent(channel.type);
  const copy = CHANNEL_COPY[channel.type];
  const href = `/dashboard/channels/${channel.type}`;
  const live = channel.status !== "disconnected";

  return (
    <Card className="flex min-w-0 flex-col">
      <div className="flex items-start gap-3 px-4 pt-4 sm:px-5">
        <ChannelIcon type={channel.type} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">{copy.name}</h2>
            <ChannelStatus channel={channel} />
          </div>
          <p className="mt-0.5 truncate text-sm text-slate-500">{live && channel.displayName ? channel.displayName : copy.tagline}</p>
        </div>
      </div>

      <div className="flex-1 space-y-3 px-4 py-4 sm:px-5">
        {channel.status === "error" && channel.lastError && (
          <p className="flex gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-700">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">{channel.lastError.message}</span>
          </p>
        )}
        {live ? (
          <>
            <Toggle
              checked={channel.agentEnabled}
              disabled={setAgent.isPending}
              onChange={(v) =>
                setAgent.mutate(v, {
                  onSuccess: () => toast.success(v ? "AI agent will reply on " + copy.name : "AI agent is off for " + copy.name),
                  onError: (e) => toast.error(e.message),
                })
              }
              label="AI agent replies"
              description={channel.agentEnabled ? "Answers customers for you, day and night" : "You answer every message yourself"}
            />
            <p className="text-xs text-slate-500">{channel.lastInboundAt ? `Last customer message ${formatDateTime(channel.lastInboundAt)}` : "No customer messages yet"}</p>
          </>
        ) : (
          <p className="text-sm text-slate-500">
            {channel.type === "whatsapp" ? "Let customers order by WhatsApp. The AI agent can answer and take orders." : "Answer Instagram DMs here and let the AI agent take orders."}
          </p>
        )}
      </div>

      <div className="border-t border-slate-100 px-4 py-3 sm:px-5">
        <ButtonLink href={href} variant={live ? "secondary" : "primary"} fullWidth icon={live ? undefined : <ArrowRight size={16} aria-hidden />}>
          {live ? "Manage" : `Connect ${copy.name}`}
        </ButtonLink>
      </div>
    </Card>
  );
}

export default function ChannelsOverview() {
  const query = useChannels();

  return (
    <>
      <PageHeader
        title="Social channels"
        description="Connect WhatsApp and Instagram so customers can order by message."
        actions={
          <ButtonLink href="/dashboard/inbox" variant="secondary" icon={<Inbox size={16} aria-hidden />}>
            Open inbox
          </ButtonLink>
        }
      />
      {query.error ? (
        <Card>
          <ErrorState onRetry={() => void query.refetch()} />
        </Card>
      ) : !query.data ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1].map((i) => (
            <Card key={i} className="p-5">
              <SkeletonText lines={4} />
            </Card>
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            {query.data.channels.map((c) => (
              <ChannelCard key={c.type} channel={c} />
            ))}
          </div>
          {!query.data.setup.metaConfigured && (
            <p className="mt-4 text-sm text-slate-500">
              Real WhatsApp and Instagram connections need Meta business verification (1–4 weeks). Until then, use <strong>demo mode</strong> to try the inbox and the
              AI agent. <Link href="/dashboard/channels/whatsapp" className="font-semibold text-emerald-700 hover:underline">See how to connect</Link>
            </p>
          )}
        </>
      )}
    </>
  );
}
