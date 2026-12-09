import { Suspense } from "react";

import OrderDetail from "@/components/orders/OrderDetail";
import { Card, SkeletonText } from "@/components/ui";

export default function OrderPage() {
  return (
    <Suspense
      fallback={
        <Card className="p-5">
          <SkeletonText lines={6} />
        </Card>
      }
    >
      <OrderDetail />
    </Suspense>
  );
}
