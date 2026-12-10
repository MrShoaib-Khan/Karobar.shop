import { Suspense } from "react";

import RateCalculator from "@/components/shipping/RateCalculator";
import { Card, SkeletonText } from "@/components/ui";

/** /dashboard/shipping/calculator?to=Karachi&kg=1 */
export default function Page() {
  return (
    <Suspense
      fallback={
        <Card className="p-5">
          <SkeletonText lines={6} />
        </Card>
      }
    >
      <RateCalculator />
    </Suspense>
  );
}
