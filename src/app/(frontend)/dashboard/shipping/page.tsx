import { Suspense } from "react";

import ShippingPage from "@/components/shipping/ShippingPage";
import { Card, SkeletonList } from "@/components/ui";

export default function Page() {
  return (
    <Suspense
      fallback={
        <Card>
          <SkeletonList rows={6} />
        </Card>
      }
    >
      <ShippingPage />
    </Suspense>
  );
}
