import { Suspense } from "react";

import CustomersList from "@/components/customers/CustomersList";
import { Card, SkeletonList } from "@/components/ui";

export default function CustomersPage() {
  return (
    <Suspense
      fallback={
        <Card>
          <SkeletonList rows={6} />
        </Card>
      }
    >
      <CustomersList />
    </Suspense>
  );
}
