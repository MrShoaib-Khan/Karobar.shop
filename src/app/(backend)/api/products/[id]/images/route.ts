import { ok, parseBody, toObjectId, withApi, badRequest } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { addProductImages, reorderProductImages } from "@/services/products";
import { imageReorderSchema } from "@/validators/products";

type Params = { id: string };

/** `POST /api/products/[id]/images` multipart (`file`, or several `files`) → `201 { product }` */
export const POST = withApi<Params>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const id = toObjectId((await params).id, "Product");
  await enforceRateLimit(`product-images:${sellerId.toString()}`, 120, 3600, "Too many uploads. Please wait a bit and try again.");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw badRequest("Please upload the photo as multipart form data", undefined, "INVALID_FORM");
  }
  const files = [...form.getAll("file"), ...form.getAll("files")];
  return ok({ product: await addProductImages({ sellerId, actor }, id, files) }, 201);
});

/** `PATCH /api/products/[id]/images` `{ imageIds }` (new order, first = cover) → `{ product }` */
export const PATCH = withApi<Params>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const id = toObjectId((await params).id, "Product");
  const body = await parseBody(req, imageReorderSchema);
  return ok({ product: await reorderProductImages({ sellerId, actor }, id, body) });
});
