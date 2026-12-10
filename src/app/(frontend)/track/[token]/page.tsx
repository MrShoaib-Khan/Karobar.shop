import { Suspense } from "react";

import TrackPage from "@/components/track/TrackPage";
import { Card, SkeletonText } from "@/components/ui";

/** Public order tracking page: /track/<order public token>. */
export default function Track() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-xl px-3 pt-4">
          <Card className="p-5">
            <SkeletonText lines={8} />
          </Card>
        </div>
      }
    >
      <TrackPage />
    </Suspense>
  );
}
