import { Suspense } from "react";

import OrdersList from "@/components/orders/OrdersList";
import { Card, SkeletonList } from "@/components/ui";

export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <Card>
          <SkeletonList rows={6} />
        </Card>
      }
    >
      <OrdersList />
    </Suspense>
  );
}
