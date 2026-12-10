import { ok, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { getSellerDetail } from "@/services/admin";

export const GET = withApi<{ id: string }>(async (req, { params }) => {
  await requireAdmin(req);
  const sellerId = toObjectId((await params).id, "Seller");
  return ok(await getSellerDetail(sellerId));
});
