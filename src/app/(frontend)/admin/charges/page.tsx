import { Suspense } from "react";

import ChargesPage from "@/components/admin/ChargesPage";
import { Card, SkeletonList } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<Card><SkeletonList rows={5} /></Card>}>
      <ChargesPage />
    </Suspense>
  );
}
