import { ChartNoAxesCombined } from "lucide-react";

import ComingSoon from "@/components/dashboard/ComingSoon";

export default function ReportsPage() {
  return <ComingSoon title="Reports" description="How your business is doing." icon={ChartNoAxesCombined} what="Sales over time, orders by channel, return rate and COD still to be received." />;
}
