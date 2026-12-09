import { Inbox } from "lucide-react";

import ComingSoon from "@/components/dashboard/ComingSoon";

export default function InboxPage() {
  return <ComingSoon title="Inbox" description="All customer chats in one place." icon={Inbox} what="Read and reply to WhatsApp and Instagram messages, and take over from the AI agent when needed." />;
}
