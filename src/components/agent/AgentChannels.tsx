"use client";

import { Hand } from "lucide-react";
import Link from "next/link";

import { Card, CardBody, CardHeader, SkeletonText, useToast } from "@/components/ui";
import type { ChannelDTO } from "@/lib/channels/dto";

import { CHANNEL_COPY, ChannelIcon, Toggle } from "../channels/bits";
import { useChannels, useSetAgent } from "../channels/hooks";
import { useInboxSummary } from "../inbox/hooks";

function ChannelRow({ channel, masterOn }: { channel: ChannelDTO; masterOn: boolean }) {
  const toast = useToast();
  const setAgent = useSetAgent(channel.type);
  const name = CHANNEL_COPY[channel.type].name;
  const connected = channel.status !== "disconnected";

  if (!connected) {
    return (
      <div className="flex min-h-11 items-center gap-3 py-2">
        <ChannelIcon type={channel.type} size="md" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">{name}</p>
          <p className="text-xs text-slate-500">Not connected</p>
        </div>
        <Link href={`/dashboard/channels/${channel.type}`} className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">
          Connect
        </Link>
      </div>
    );
  }

  const on = masterOn && channel.agentEnabled;
  return (
    <div className="flex items-center gap-3 py-2">
      <ChannelIcon type={channel.type} size="md" />
      <div className="min-w-0 flex-1">
        <Toggle
          checked={channel.agentEnabled}
          disabled={setAgent.isPending}
          onChange={(v) => setAgent.mutate(v, { onSuccess: () => toast.success(v ? `AI agent will reply on ${name}` : `AI agent is off for ${name}`), onError: (e) => toast.error(e.message) })}
          label={`Replies on ${name}`}
          description={
            channel.status === "error"
              ? "Connection problem: messages can't get through. Fix it in Social channels."
              : on
                ? "Answers customers and takes orders"
                : !channel.agentEnabled
                  ? "Off: every message waits for you in the Inbox"
                  : "Waiting: turn the AI agent on above"
          }
        />
      </div>
    </div>
  );
}

/** Where the agent replies (per channel on/off) and how many chats the seller has taken over. */
export default function AgentChannels({ masterOn }: { masterOn: boolean }) {
  const channels = useChannels();
  const summary = useInboxSummary();
  const takenOver = summary.data?.takenOver ?? 0;

  return (
    <Card>
      <CardHeader title="Where it replies" description="Turn the agent on or off for each channel." />
      <CardBody className="pt-0">
        {!channels.data ? (
          <SkeletonText lines={3} />
        ) : (
          <div className="divide-y divide-slate-100">
            {channels.data.channels.map((c) => (
              <ChannelRow key={c.type} channel={c} masterOn={masterOn} />
            ))}
          </div>
        )}
        {takenOver > 0 && (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
            <Hand size={16} className="mt-0.5 shrink-0 text-slate-500" aria-hidden />
            <span>
              You&apos;re handling {takenOver} {takenOver === 1 ? "chat" : "chats"} yourself, so the AI is paused there.{" "}
              <Link href="/dashboard/inbox" className="font-semibold text-emerald-700 hover:underline">
                Open inbox
              </Link>
            </span>
          </p>
        )}
      </CardBody>
    </Card>
  );
}
