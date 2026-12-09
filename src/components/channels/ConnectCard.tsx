"use client";

import { FlaskConical, Info, PlugZap } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button, Card, CardBody, CardHeader, Field, TextInput, useToast } from "@/components/ui";
import type { ChannelType } from "@/constants/channels";
import { isApiError } from "@/lib/fetcher";

import { CHANNEL_COPY } from "./bits";
import { useConnectChannel } from "./hooks";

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

export default function ConnectCard({ type, metaConfigured, reconnect }: { type: ChannelType; metaConfigured: boolean; reconnect?: boolean }) {
  const toast = useToast();
  const connect = useConnectChannel(type);
  const [form, setForm] = useState({ accountId: "", businessAccountId: "", accessToken: "" });
  const [mode, setMode] = useState<"demo" | "meta" | null>(null);
  const labels = LABELS[type];
  const name = CHANNEL_COPY[type].name;
  const fieldError = (f: string) => (mode === "meta" && isApiError(connect.error) ? connect.error.fieldError(f) : undefined);

  const run = (body: Parameters<typeof connect.mutate>[0]) => {
    setMode(body.mode);
    connect.mutate(body, {
      onSuccess: (r) => (r.test.ok ? toast.success(r.test.message) : toast.error("Saved, but the connection test failed", r.test.message)),
      onError: (e) => toast.error(e.message),
    });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run({ mode: "meta", accountId: form.accountId, accessToken: form.accessToken, ...(type === "whatsapp" ? { businessAccountId: form.businessAccountId } : {}) });
  };

  return (
    <Card>
      <CardHeader title={reconnect ? `Update ${name} details` : `Connect ${name}`} description="Try it in demo mode, or connect your real account." />
      <CardBody className="space-y-5">
        {!reconnect && (
          <div className="flex flex-col gap-3 rounded-2xl border border-violet-100 bg-violet-50/60 p-4 sm:flex-row sm:items-center">
            <FlaskConical size={22} className="shrink-0 text-violet-600" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-900">Demo mode</p>
              <p className="text-xs text-slate-600">Works instantly, no Meta account needed. Messages are not really sent; you can play the customer yourself.</p>
            </div>
            <Button variant="secondary" loading={connect.isPending && mode === "demo"} disabled={connect.isPending} onClick={() => run({ mode: "demo" })}>
              Use demo mode
            </Button>
          </div>
        )}

        <form onSubmit={submit} className="space-y-4" noValidate>
          <p className="text-sm font-bold text-slate-900">Your {name} Business account</p>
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
          <Button type="submit" icon={<PlugZap size={16} aria-hidden />} loading={connect.isPending && mode === "meta"} disabled={!metaConfigured || connect.isPending} className="w-full sm:w-auto">
            {reconnect ? "Save and test" : `Connect ${name}`}
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}
