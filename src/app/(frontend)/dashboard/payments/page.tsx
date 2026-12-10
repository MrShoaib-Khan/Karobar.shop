import { Suspense } from "react";

import PaymentsPage from "@/components/payments/PaymentsPage";
import { Card, SkeletonList } from "@/components/ui";

export default function Payments() {
  return (
    <Suspense
      fallback={
        <Card>
          <SkeletonList rows={6} />
        </Card>
      }
    >
      <PaymentsPage />
    </Suspense>
  );
}
