import type { Metadata } from "next";
import { Suspense } from "react";

import NotificationsPage from "@/components/notifications/NotificationsPage";
import { Card, SkeletonList } from "@/components/ui";

export const metadata: Metadata = { title: "Notifications · Karobar.shop" };

export default function Page() {
  return (
    <Suspense
      fallback={
        <Card className="mx-auto max-w-3xl p-5">
          <SkeletonList rows={6} />
        </Card>
      }
    >
      <NotificationsPage />
    </Suspense>
  );
}
