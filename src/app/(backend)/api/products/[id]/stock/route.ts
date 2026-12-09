import { ok, parseBody, toObjectId, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { adjustStock } from "@/services/products";
import { stockAdjustSchema } from "@/validators/products";

type Params = { id: string };

/** `POST /api/products/[id]/stock` `{ mode: "set" | "add" | "remove", quantity, reason }` → `{ product }` */
export const POST = withApi<Params>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const id = toObjectId((await params).id, "Product");
  const body = await parseBody(req, stockAdjustSchema);
  return ok({ product: await adjustStock({ sellerId, actor }, id, body) });
});
