import { Suspense } from "react";

import ActivityPage from "@/components/admin/ActivityPage";
import { Card, SkeletonList } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<Card><SkeletonList rows={5} /></Card>}>
      <ActivityPage />
    </Suspense>
  );
}
