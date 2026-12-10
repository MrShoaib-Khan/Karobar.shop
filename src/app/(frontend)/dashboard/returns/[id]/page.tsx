import { Suspense } from "react";

import ReturnDetail from "@/components/returns/ReturnDetail";
import { Card, SkeletonText } from "@/components/ui";

export default function ReturnRequestPage() {
  return (
    <Suspense
      fallback={
        <Card className="p-5">
          <SkeletonText lines={6} />
        </Card>
      }
    >
      <ReturnDetail />
    </Suspense>
  );
}
