import type { Metadata } from "next";
import { Suspense } from "react";

import SettingsPage from "@/components/settings/SettingsPage";
import { Card, SkeletonText } from "@/components/ui";

export const metadata: Metadata = { title: "Settings · Karobar.shop" };

export default function Page() {
  return (
    <Suspense
      fallback={
        <Card className="mx-auto max-w-3xl p-5">
          <SkeletonText lines={6} />
        </Card>
      }
    >
      <SettingsPage />
    </Suspense>
  );
}
