"use client";

import { AlertTriangle, ArrowLeft, Inbox, MessageSquarePlus, Send, Unplug, Wifi } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Button, ButtonLink, Card, CardBody, CardHeader, ConfirmDialog, ErrorState, Field, PageHeader, SkeletonText, TextInput, useToast } from "@/components/ui";
import type { ChannelType } from "@/constants/channels";
import type { ChannelDTO, ChannelSetupDTO } from "@/lib/channels/dto";
import { isApiError } from "@/lib/fetcher";
import { formatDateTime } from "@/services/orders/format";

import SimulatorModal from "../inbox/SimulatorModal";

import { CHANNEL_COPY, ChannelIcon, ChannelStatus, CopyField, Toggle } from "./bits";
import ConnectCard from "./ConnectCard";
import { useChannels, useDisconnectChannel, useSendTestMessage, useSetAgent, useTestChannel } from "./hooks";
import SetupGuide from "./SetupGuide";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2 text-sm">
      <span className="shrink-0 text-slate-500">{label}</span>
      <span className="min-w-0 break-words text-right font-medium text-slate-900">{children}</span>
    </div>
  );
}

function ConnectionCard({ channel }: { channel: ChannelDTO }) {
  const toast = useToast();
  const test = useTestChannel(channel.type);
  const disconnect = useDisconnectChannel(channel.type);
  const [confirming, setConfirming] = useState(false);
  const name = CHANNEL_COPY[channel.type].name;

  return (
    <Card>
      <CardHeader title="Connection" action={<ChannelStatus channel={channel} />} />
      <CardBody className="space-y-4">
        {channel.status === "error" && channel.lastError && (
          <div className="flex gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-700">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
            <div className="min-w-0">
              <p className="font-semibold">Something is wrong with this connection</p>
              <p className="break-words">{channel.lastError.message}</p>
              <p className="mt-1 text-xs text-red-600/80">{formatDateTime(channel.lastError.at)}</p>
            </div>
          </div>
        )}
        <div className="divide-y divide-slate-100">
          <Row label={CHANNEL_COPY[channel.type].handleLabel}>{channel.displayName ?? "—"}</Row>
          <Row label="Type">{channel.isDemo ? "Demo mode (nothing is really sent)" : channel.type === "whatsapp" ? "WhatsApp Cloud API" : "Instagram messaging"}</Row>
          {!channel.isDemo && channel.externalAccountId && <Row label={channel.type === "whatsapp" ? "Phone number ID" : "Account ID"}>{channel.externalAccountId}</Row>}
          {channel.connectedAt && <Row label="Connected">{formatDateTime(channel.connectedAt)}</Row>}
          <Row label="Last customer message">{channel.lastInboundAt ? formatDateTime(channel.lastInboundAt) : "None yet"}</Row>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            variant="secondary"
            icon={<Wifi size={16} aria-hidden />}
            loading={test.isPending}
            onClick={() => test.mutate(undefined, { onSuccess: (r) => (r.test.ok ? toast.success(r.test.message) : toast.error("Connection test failed", r.test.message)), onError: (e) => toast.error(e.message) })}
          >
            Test connection
          </Button>
          <Button variant="ghost" className="text-red-600! hover:bg-red-50!" icon={<Unplug size={16} aria-hidden />} onClick={() => setConfirming(true)}>
            Disconnect
          </Button>
        </div>
      </CardBody>
      <ConfirmDialog
        open={confirming}
        tone="danger"
        title={`Disconnect ${name}?`}
        description={`Your chats stay in the Inbox, but you can't send or receive ${name} messages until you connect again. Open chats will be marked for you to answer.`}
        confirmLabel="Disconnect"
        loading={disconnect.isPending}
        onCancel={() => setConfirming(false)}
        onConfirm={() =>
          disconnect.mutate(undefined, {
            onSuccess: () => {
              setConfirming(false);
              toast.success(`${name} disconnected`);
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </Card>
  );
}

function AgentCard({ channel }: { channel: ChannelDTO }) {
  const toast = useToast();
  const setAgent = useSetAgent(channel.type);
  return (
    <Card>
      <CardBody>
        <Toggle
          checked={channel.agentEnabled}
          disabled={setAgent.isPending}
          onChange={(v) => setAgent.mutate(v, { onSuccess: () => toast.success(v ? "AI agent is on" : "AI agent is off"), onError: (e) => toast.error(e.message) })}
          label="AI agent replies on this channel"
          description={
            channel.agentEnabled
              ? "The agent answers questions and takes orders. You can take over any chat from the Inbox."
              : "Every message waits for you in the Inbox."
          }
        />
        <p className="mt-2 text-xs text-slate-500">
          Change how the agent talks in <Link href="/dashboard/ai-agent" className="font-semibold text-emerald-700 hover:underline">AI Agent settings</Link>.
        </p>
      </CardBody>
    </Card>
  );
}

function TestMessageCard({ type }: { type: ChannelType }) {
  const toast = useToast();
  const send = useSendTestMessage(type);
  const [to, setTo] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    send.mutate(to, {
      onSuccess: (r) => (r.message.status === "failed" ? toast.error("The test message failed", r.message.error?.message) : toast.success("Test message sent", "You'll find it in the Inbox.")),
      onError: (e) => toast.error(e.message),
    });
  };
  const fieldError = isApiError(send.error) ? send.error.fieldError("to") : undefined;
  return (
    <Card>
      <CardHeader title="Send a test message" description={type === "whatsapp" ? "Sends Meta's ready-made “hello_world” message to a number." : "Sends a short hello to an Instagram user who has messaged you."} />
      <CardBody>
        <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <Field label={type === "whatsapp" ? "Phone number" : "Customer's Instagram ID"} error={fieldError} className="flex-1">
            <TextInput
              value={to}
              onChange={(e) => setTo(e.target.value)}
              inputMode={type === "whatsapp" ? "tel" : "text"}
              placeholder={type === "whatsapp" ? "0300 1234567" : "e.g. 17841400000000000"}
            />
          </Field>
          <Button type="submit" variant="secondary" icon={<Send size={16} aria-hidden />} loading={send.isPending} disabled={!to.trim()} className="sm:mt-7">
            Send test
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}

function WebhookCard({ type, setup }: { type: ChannelType; setup: ChannelSetupDTO }) {
  return (
    <Card>
      <CardHeader title="Webhook settings" description="Paste these into Meta's webhook settings for your app." />
      <CardBody className="space-y-4">
        <CopyField label="Callback URL" value={setup.webhookUrls[type]} />
        {setup.verifyToken ? (
          <CopyField label="Verify token" value={setup.verifyToken} secret />
        ) : (
          <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-600">The verify token appears here once real connections are switched on for this server.</p>
        )}
        <p className="text-xs text-slate-500">Subscribe to the “messages” field. Graph API {setup.graphVersion}.</p>
      </CardBody>
    </Card>
  );
}

export default function ChannelDetail({ type }: { type: ChannelType }) {
  const query = useChannels();
  const [simulating, setSimulating] = useState(false);
  const copy = CHANNEL_COPY[type];
  const channel = query.data?.channels.find((c) => c.type === type);
  const setup = query.data?.setup;
  const live = channel && channel.status !== "disconnected";

  return (
    <>
      <PageHeader
        backLink={
          <Link href="/dashboard/channels" className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800">
            <ArrowLeft size={16} aria-hidden /> Social channels
          </Link>
        }
        title={
          <span className="inline-flex items-center gap-3">
            <ChannelIcon type={type} /> {copy.name}
          </span>
        }
        description={copy.tagline}
        actions={
          live ? (
            <>
              {channel.isDemo && setup?.simulatorEnabled && (
                <Button variant="secondary" icon={<MessageSquarePlus size={16} aria-hidden />} onClick={() => setSimulating(true)}>
                  Play the customer
                </Button>
              )}
              <ButtonLink href={`/dashboard/inbox?channel=${type}`} icon={<Inbox size={16} aria-hidden />}>
                Open inbox
              </ButtonLink>
            </>
          ) : undefined
        }
      />

      {query.error ? (
        <Card>
          <ErrorState onRetry={() => void query.refetch()} />
        </Card>
      ) : !channel || !setup ? (
        <Card className="p-5">
          <SkeletonText lines={6} />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="min-w-0 space-y-4 lg:col-span-2">
            {live ? (
              <>
                <ConnectionCard channel={channel} />
                <AgentCard channel={channel} />
                <TestMessageCard type={type} />
                {channel.status === "error" && !channel.isDemo && <ConnectCard type={type} metaConfigured={setup.metaConfigured} reconnect />}
              </>
            ) : (
              <ConnectCard type={type} metaConfigured={setup.metaConfigured} />
            )}
          </div>
          <div className="min-w-0 space-y-4">
            <SetupGuide type={type} />
            <WebhookCard type={type} setup={setup} />
          </div>
        </div>
      )}
      {simulating && <SimulatorModal open onClose={() => setSimulating(false)} channels={query.data?.channels ?? []} defaultType={type} />}
    </>
  );
}
