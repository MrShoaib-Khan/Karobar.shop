import { Suspense } from "react";

import PayPage, { PayPageSkeleton } from "@/components/payments/public/PayPage";

export default function PayTokenPage() {
  return (
    <Suspense fallback={<PayPageSkeleton />}>
      <PayPage />
    </Suspense>
  );
}
