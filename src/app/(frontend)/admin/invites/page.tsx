import { Suspense } from "react";

import InvitesPage from "@/components/admin/InvitesPage";
import { Card, SkeletonList } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<Card><SkeletonList rows={5} /></Card>}>
      <InvitesPage />
    </Suspense>
  );
}
