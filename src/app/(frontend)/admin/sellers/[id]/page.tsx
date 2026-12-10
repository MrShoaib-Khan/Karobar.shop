import { Suspense } from "react";

import SellerDetailPage from "@/components/admin/SellerDetailPage";
import { Card, SkeletonText } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<Card className="p-5"><SkeletonText lines={6} /></Card>}>
      <SellerDetailPage />
    </Suspense>
  );
}
