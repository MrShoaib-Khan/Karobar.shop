import { MessageCircle } from "lucide-react";

import ComingSoon from "@/components/dashboard/ComingSoon";

export default function WhatsAppChannelPage() {
  return <ComingSoon title="WhatsApp" description="Your WhatsApp Business number." icon={MessageCircle} what="Connect your WhatsApp Business number, send a test message and let the AI agent reply to customers." />;
}
