import type { Metadata } from "next";
import { Suspense } from "react";

import AgentPage from "@/components/agent/AgentPage";
import { Card, SkeletonText } from "@/components/ui";

export const metadata: Metadata = { title: "AI Agent · Karobar.shop" };

export default function Page() {
  return (
    <Suspense
      fallback={
        <Card className="mx-auto max-w-6xl p-5">
          <SkeletonText lines={8} />
        </Card>
      }
    >
      <AgentPage />
    </Suspense>
  );
}
