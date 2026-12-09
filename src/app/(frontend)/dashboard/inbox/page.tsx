import { Suspense } from "react";

import InboxView from "@/components/inbox/InboxView";
import { Card, SkeletonList } from "@/components/ui";

export default function InboxPage() {
  return (
    <Suspense
      fallback={
        <Card>
          <SkeletonList rows={6} />
        </Card>
      }
    >
      <InboxView />
    </Suspense>
  );
}
