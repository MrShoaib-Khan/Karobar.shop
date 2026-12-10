import { Suspense } from "react";

import ReturnsPage from "@/components/returns/ReturnsPage";
import { Card, SkeletonList } from "@/components/ui";

export default function Returns() {
  return (
    <Suspense
      fallback={
        <Card>
          <SkeletonList rows={6} />
        </Card>
      }
    >
      <ReturnsPage />
    </Suspense>
  );
}
