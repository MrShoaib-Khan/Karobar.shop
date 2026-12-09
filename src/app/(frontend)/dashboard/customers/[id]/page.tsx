import { Suspense } from "react";

import CustomerDetail from "@/components/customers/CustomerDetail";
import { Card, SkeletonText } from "@/components/ui";

export default function CustomerPage() {
  return (
    <Suspense
      fallback={
        <Card className="p-5">
          <SkeletonText lines={6} />
        </Card>
      }
    >
      <CustomerDetail />
    </Suspense>
  );
}
