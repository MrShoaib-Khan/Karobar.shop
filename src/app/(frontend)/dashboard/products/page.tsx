import { Suspense } from "react";

import ProductsView from "@/components/products/ProductsView";
import { Card, PageHeader, SkeletonList } from "@/components/ui";

function ProductsFallback() {
  return (
    <>
      <PageHeader title="Products" description="Everything you sell — prices, photos and stock in one place." />
      <Card>
        <SkeletonList rows={6} />
      </Card>
    </>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<ProductsFallback />}>
      <ProductsView />
    </Suspense>
  );
}
