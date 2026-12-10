import { Suspense } from "react";

import LeadsPage from "@/components/admin/LeadsPage";
import { Card, SkeletonList } from "@/components/ui";

export default function Page() {
  return (
    <Suspense
      fallback={
        <Card>
          <SkeletonList rows={5} />
        </Card>
      }
    >
      <LeadsPage />
    </Suspense>
  );
}
