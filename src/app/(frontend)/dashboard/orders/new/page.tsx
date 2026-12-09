import { Suspense } from "react";

import NewOrderWizard from "@/components/orders/NewOrderWizard";
import { Card, SkeletonText } from "@/components/ui";

export default function NewOrderPage() {
  return (
    <Suspense
      fallback={
        <Card className="p-5">
          <SkeletonText lines={5} />
        </Card>
      }
    >
      <NewOrderWizard />
    </Suspense>
  );
}
