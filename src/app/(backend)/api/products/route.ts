import { ok, parseBody, parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { createProduct, listProducts } from "@/services/products";
import { productCreateSchema, productListQuerySchema } from "@/validators/products";

/** `GET /api/products?search=&status=&categoryId=&lowStock=1&page=&limit=&sort=` → `{ items, total, page, limit, totalPages }` */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const query = parseQuery(req.nextUrl.searchParams, productListQuerySchema);
  return ok(await listProducts(sellerId, query));
});

/** `POST /api/products` (JSON) → `201 { product }` */
export const POST = withApi(async (req) => {
  const { sellerId, actor } = await requireSeller(req);
  const body = await parseBody(req, productCreateSchema);
  const product = await createProduct({ sellerId, actor }, body);
  return ok({ product }, 201);
});
