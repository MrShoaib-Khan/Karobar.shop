import { Suspense } from "react";

import PlanEditorPage from "@/components/admin/PlanEditorPage";
import { Card, SkeletonText } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<Card className="p-5"><SkeletonText lines={8} /></Card>}>
      <PlanEditorPage />
    </Suspense>
  );
}
