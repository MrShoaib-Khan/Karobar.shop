import { ok, toObjectId, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { removeProductImage } from "@/services/products";

type Params = { id: string; imageId: string };

/** `DELETE /api/products/[id]/images/[imageId]` → `{ product }` (the stored file is deleted too). */
export const DELETE = withApi<Params>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id, imageId } = await params;
  const product = await removeProductImage({ sellerId, actor }, toObjectId(id, "Product"), toObjectId(imageId, "Photo"));
  return ok({ product });
});
