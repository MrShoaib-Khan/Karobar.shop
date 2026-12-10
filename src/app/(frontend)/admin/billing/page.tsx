import { Suspense } from "react";

import BillingPage from "@/components/admin/BillingPage";
import { Card, SkeletonList } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<Card><SkeletonList rows={5} /></Card>}>
      <BillingPage />
    </Suspense>
  );
}
