"use client";

import { FlaskConical, Info, PlugZap } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button, Card, CardBody, CardHeader, Field, TextInput, useToast } from "@/components/ui";
import type { ChannelType } from "@/constants/channels";
import type { ChannelSetupDTO } from "@/lib/channels/dto";
import { isApiError } from "@/lib/fetcher";

import { CHANNEL_COPY } from "./bits";
import { useConnectChannel } from "./hooks";
import AdvancedSetup from "./SetupGuide";

const LABELS: Record<ChannelType, { account: string; accountHint: string; token: string; tokenHint: string }> = {
  whatsapp: {
    account: "Phone number ID",
    accountHint: "WhatsApp → API Setup in Meta's dashboard. Not your phone number.",
    token: "Access token",
    tokenHint: "Use a permanent (system user) token. It's stored encrypted and never shown again.",
  },
  instagram: {
    account: "Instagram account ID",
    accountHint: "The ID of your Instagram business account (a long number).",
    token: "Page access token",
    tokenHint: "From the Facebook Page linked to your Instagram. Stored encrypted, never shown again.",
  },
};

/** The real-account form (phone number ID / account ID + token). */
export function MetaForm({ type, metaConfigured, reconnect }: { type: ChannelType; metaConfigured: boolean; reconnect?: boolean }) {
  const toast = useToast();
  const connect = useConnectChannel(type);
  const [form, setForm] = useState({ accountId: "", businessAccountId: "", accessToken: "" });
  const labels = LABELS[type];
  const name = CHANNEL_COPY[type].name;
  const fieldError = (f: string) => (isApiError(connect.error) ? connect.error.fieldError(f) : undefined);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    connect.mutate(
      { mode: "meta", accountId: form.accountId, accessToken: form.accessToken, ...(type === "whatsapp" ? { businessAccountId: form.businessAccountId } : {}) },
      {
        onSuccess: (r) => (r.test.ok ? toast.success(r.test.message) : toast.error("Saved, but the connection test failed", r.test.message)),
        onError: (e) => toast.error(e.message),
      }
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {!reconnect && <p className="text-sm font-bold text-slate-900">Your {name} Business account</p>}
      {!metaConfigured && (
        <p className="flex gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
          <Info size={16} className="shrink-0" aria-hidden />
          Real connections aren’t switched on for this Karobar.shop server yet. Ask support, or use demo mode for now.
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={labels.account} hint={labels.accountHint} error={fieldError("accountId")} required>
          <TextInput inputMode="numeric" autoComplete="off" value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })} placeholder="e.g. 106540352242922" />
        </Field>
        {type === "whatsapp" && (
          <Field label="WhatsApp Business Account ID" hint="Shown under the phone number ID in Meta's dashboard." error={fieldError("businessAccountId")} required>
            <TextInput inputMode="numeric" autoComplete="off" value={form.businessAccountId} onChange={(e) => setForm({ ...form, businessAccountId: e.target.value })} placeholder="e.g. 102290129340398" />
          </Field>
        )}
      </div>
      <Field label={labels.token} hint={labels.tokenHint} error={fieldError("accessToken")} required>
        <TextInput type="password" autoComplete="off" value={form.accessToken} onChange={(e) => setForm({ ...form, accessToken: e.target.value })} placeholder="EAAG…" />
      </Field>
      <Button type="submit" icon={<PlugZap size={16} aria-hidden />} loading={connect.isPending} disabled={!metaConfigured || connect.isPending} className="w-full sm:w-auto">
        {reconnect ? "Save and test" : `Connect ${name}`}
      </Button>
    </form>
  );
}

/** Not connected yet: demo mode first (one tap), the real-account setup folded under "Advanced". */
export default function ConnectCard({ type, setup }: { type: ChannelType; setup: ChannelSetupDTO }) {
  const toast = useToast();
  const connect = useConnectChannel(type);
  const name = CHANNEL_COPY[type].name;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title={`Connect ${name}`} description={type === "whatsapp" ? "Answer customers and take orders from your WhatsApp chats." : "Answer Instagram DMs and take orders, all in one inbox."} />
        <CardBody className="space-y-4">
          <div className="flex gap-3 rounded-2xl border border-violet-100 bg-violet-50/60 p-4">
            <FlaskConical size={22} className="mt-0.5 shrink-0 text-violet-600" aria-hidden />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900">Try it now in demo mode</p>
              <p className="mt-0.5 text-sm text-slate-600">Works instantly. Messages aren’t really sent: you play the customer and watch the AI agent answer and take orders.</p>
            </div>
          </div>
          <Button
            fullWidth
            className="sm:w-auto"
            loading={connect.isPending}
            onClick={() => connect.mutate({ mode: "demo" }, { onSuccess: (r) => toast.success(r.test.message), onError: (e) => toast.error(e.message) })}
          >
            Use demo mode
          </Button>
        </CardBody>
      </Card>
      <AdvancedSetup type={type} setup={setup}>
        <MetaForm type={type} metaConfigured={setup.metaConfigured} />
      </AdvancedSetup>
    </div>
  );
}

/** A real connection stopped working: enter new details. */
export function ReconnectCard({ type, metaConfigured }: { type: ChannelType; metaConfigured: boolean }) {
  return (
    <Card>
      <CardHeader title={`Update your ${CHANNEL_COPY[type].name} details`} description="Paste a new access token (or account ID) to reconnect." />
      <CardBody>
        <MetaForm type={type} metaConfigured={metaConfigured} reconnect />
      </CardBody>
    </Card>
  );
}
