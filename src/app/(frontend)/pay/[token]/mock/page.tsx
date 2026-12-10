import { Suspense } from "react";

import MockGateway from "@/components/payments/public/MockGateway";
import { PayPageSkeleton } from "@/components/payments/public/PayPage";

export default function MockGatewayPage() {
  return (
    <Suspense fallback={<PayPageSkeleton />}>
      <MockGateway />
    </Suspense>
  );
}
