import { Suspense } from "react";

import SellersPage from "@/components/admin/SellersPage";
import { Card, SkeletonList } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<Card><SkeletonList rows={6} /></Card>}>
      <SellersPage />
    </Suspense>
  );
}
