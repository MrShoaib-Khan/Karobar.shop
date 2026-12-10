"use client";

import { ChevronDown, Wrench } from "lucide-react";
import type { ReactNode } from "react";

import { Card } from "@/components/ui";
import type { ChannelType } from "@/constants/channels";
import type { ChannelSetupDTO } from "@/lib/channels/dto";

import { CHANNEL_COPY, CopyField } from "./bits";

const STEPS: Record<ChannelType, string[]> = {
  whatsapp: [
    "Create a Meta Business account and add WhatsApp in Meta's developer dashboard (developers.facebook.com).",
    "Verify your business with Meta. This usually takes 1–4 weeks. Until then you are in test mode, which can message up to 5 test numbers.",
    "Copy the phone number ID, the WhatsApp Business Account ID and a permanent access token, and paste them below.",
    "In Meta's webhook settings, paste the webhook URL and verify token shown here, and subscribe to “messages”.",
  ],
  instagram: [
    "Switch your Instagram to a Business account and link it to a Facebook Page.",
    "In Meta's developer dashboard, add Instagram messaging to your app and get a Page access token with message permission.",
    "Copy your Instagram account ID and the Page access token, and paste them below.",
    "In Meta's webhook settings for Instagram, paste the webhook URL and verify token shown here, and subscribe to “messages”.",
  ],
};

/**
 * The technical part of connecting a real account (Meta app, IDs, tokens, webhook), folded away
 * under "Advanced" so sellers see the simple choice first. `children` is the connect form.
 */
export default function AdvancedSetup({
  type,
  setup,
  title,
  description,
  showSteps = true,
  defaultOpen = false,
  children,
}: {
  type: ChannelType;
  setup: ChannelSetupDTO;
  title?: string;
  description?: string;
  showSteps?: boolean;
  defaultOpen?: boolean;
  children?: ReactNode;
}) {
  const name = CHANNEL_COPY[type].name;
  return (
    <Card className="overflow-hidden">
      <details className="group" open={defaultOpen}>
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 sm:px-5 [&::-webkit-details-marker]:hidden">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            <Wrench size={17} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-slate-900">{title ?? `Advanced: connect your real ${name} account`}</span>
            <span className="block text-xs text-slate-500">{description ?? "Needs a verified Meta business account. Your developer or our support team can do this for you."}</span>
          </span>
          <ChevronDown size={18} className="shrink-0 text-slate-400 transition group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-5 border-t border-slate-100 px-4 py-4 sm:px-5">
          {showSteps && (
            <ol className="space-y-3">
              {STEPS[type].map((step, i) => (
                <li key={i} className="flex gap-3 text-sm text-slate-600">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-bold text-emerald-700">{i + 1}</span>
                  <span className="pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
          )}
          <div className="space-y-4 rounded-2xl bg-slate-50/80 p-3 sm:p-4">
            <p className="text-sm font-semibold text-slate-800">Webhook settings for Meta</p>
            <CopyField label="Callback URL" value={setup.webhookUrls[type]} />
            {setup.verifyToken ? (
              <CopyField label="Verify token" value={setup.verifyToken} secret />
            ) : (
              <p className="text-xs text-slate-600">The verify token appears here once real connections are switched on for this server.</p>
            )}
            <p className="text-xs text-slate-500">Subscribe to the “messages” field. Graph API {setup.graphVersion}.</p>
          </div>
          {children}
        </div>
      </details>
    </Card>
  );
}
