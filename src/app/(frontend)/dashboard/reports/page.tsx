import type { Metadata } from "next";
import { Suspense } from "react";

import ReportsPage from "@/components/analytics/ReportsPage";
import { Skeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Reports · Karobar.shop" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-6xl rounded-2xl" />}>
      <ReportsPage />
    </Suspense>
  );
}
