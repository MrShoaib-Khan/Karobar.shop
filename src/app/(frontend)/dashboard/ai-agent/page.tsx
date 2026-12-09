import { Bot } from "lucide-react";

import ComingSoon from "@/components/dashboard/ComingSoon";

export default function AiAgentPage() {
  return <ComingSoon title="AI Agent" description="Your 24/7 sales assistant." icon={Bot} what="Set how the agent greets customers, which language it uses and when it should hand a chat to you." />;
}
