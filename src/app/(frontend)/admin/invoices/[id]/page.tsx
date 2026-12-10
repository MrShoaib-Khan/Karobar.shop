import { Suspense } from "react";

import InvoiceDetailPage from "@/components/admin/InvoiceDetailPage";
import { Card, SkeletonText } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<Card className="p-5"><SkeletonText lines={8} /></Card>}>
      <InvoiceDetailPage />
    </Suspense>
  );
}
