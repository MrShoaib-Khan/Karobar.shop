import { ok, parseBody, parsePagination, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { createCategory, listCategories } from "@/services/products";
import { categoryCreateSchema } from "@/validators/products";

/** `GET /api/categories?search=&page=&limit=` (default limit 100) → `{ items: [{ …, productCount }], total, page, limit }` */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const pagination = parsePagination(req.nextUrl.searchParams, { limit: 100, maxLimit: 200 });
  return ok(await listCategories(sellerId, pagination));
});

/** `POST /api/categories` `{ name, description? }` → `201 { category }` */
export const POST = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const body = await parseBody(req, categoryCreateSchema);
  return ok({ category: await createCategory(sellerId, body) }, 201);
});
