import { Suspense } from "react";

import InviteFormPage from "@/components/admin/InviteFormPage";
import { Card, SkeletonList } from "@/components/ui";

export default function Page() {
  return (
    <Suspense
      fallback={
        <Card>
          <SkeletonList rows={4} />
        </Card>
      }
    >
      <InviteFormPage />
    </Suspense>
  );
}
