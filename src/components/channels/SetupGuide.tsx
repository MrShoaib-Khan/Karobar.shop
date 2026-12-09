import { Card, CardBody, CardHeader } from "@/components/ui";
import type { ChannelType } from "@/constants/channels";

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

export default function SetupGuide({ type }: { type: ChannelType }) {
  return (
    <Card>
      <CardHeader title="How to connect" description="Not ready yet? Use demo mode to try everything today." />
      <CardBody>
        <ol className="space-y-3">
          {STEPS[type].map((step, i) => (
            <li key={i} className="flex gap-3 text-sm text-slate-600">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-bold text-emerald-700">{i + 1}</span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
      </CardBody>
    </Card>
  );
}
