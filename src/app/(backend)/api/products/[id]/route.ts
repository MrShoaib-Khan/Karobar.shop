import { ok, parseBody, toObjectId, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { deleteProduct, getProduct, updateProduct } from "@/services/products";
import { productUpdateSchema } from "@/validators/products";

type Params = { id: string };

/** `GET /api/products/[id]` → `{ product }` */
export const GET = withApi<Params>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const id = toObjectId((await params).id, "Product");
  return ok({ product: await getProduct(sellerId, id) });
});

/** `PATCH /api/products/[id]` (any product fields) → `{ product }` */
export const PATCH = withApi<Params>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const id = toObjectId((await params).id, "Product");
  const body = await parseBody(req, productUpdateSchema);
  return ok({ product: await updateProduct({ sellerId, actor }, id, body) });
});

/** `DELETE /api/products/[id]` → `{ id, archived }` (archived when the product appears in orders). */
export const DELETE = withApi<Params>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const id = toObjectId((await params).id, "Product");
  const result = await deleteProduct({ sellerId, actor }, id);
  return ok(result, { message: result.archived ? "Product archived (it appears in orders)" : "Product deleted" });
});
