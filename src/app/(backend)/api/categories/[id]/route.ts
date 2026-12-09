import { ok, parseBody, parseQuery, toObjectId, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { deleteCategory, getCategory, updateCategory } from "@/services/products";
import { categoryDeleteQuerySchema, categoryUpdateSchema } from "@/validators/products";

type Params = { id: string };

/** `GET /api/categories/[id]` → `{ category }` */
export const GET = withApi<Params>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  return ok({ category: await getCategory(sellerId, toObjectId((await params).id, "Category")) });
});

/** `PATCH /api/categories/[id]` `{ name?, description?, sortOrder? }` → `{ category }` */
export const PATCH = withApi<Params>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const id = toObjectId((await params).id, "Category");
  const body = await parseBody(req, categoryUpdateSchema);
  return ok({ category: await updateCategory(sellerId, id, body) });
});

/**
 * `DELETE /api/categories/[id]?moveTo=<categoryId|none>` → `{ id, movedProducts, movedTo }`.
 * A category with products needs `moveTo` (409 `CATEGORY_HAS_PRODUCTS` otherwise).
 */
export const DELETE = withApi<Params>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const id = toObjectId((await params).id, "Category");
  const { moveTo } = parseQuery(req.nextUrl.searchParams, categoryDeleteQuerySchema);
  const target = moveTo === undefined || moveTo === "none" ? moveTo : toObjectId(moveTo, "Category");
  return ok(await deleteCategory(sellerId, id, target));
});
