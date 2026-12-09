import { RotateCcw } from "lucide-react";

import ComingSoon from "@/components/dashboard/ComingSoon";

export default function ReturnsPage() {
  return <ComingSoon title="Returns" description="Return requests and refunds." icon={RotateCcw} what="Review return requests with photos, approve or reject them and record refunds." />;
}
