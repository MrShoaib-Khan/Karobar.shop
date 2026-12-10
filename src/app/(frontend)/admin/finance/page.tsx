import { Suspense } from "react";

import FinancePage from "@/components/admin/FinancePage";
import { Card, SkeletonList } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<Card><SkeletonList rows={5} /></Card>}>
      <FinancePage />
    </Suspense>
  );
}
