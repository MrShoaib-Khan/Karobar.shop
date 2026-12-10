import { ok, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { audit, reactivateSeller } from "@/services/admin";

export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const sellerId = toObjectId((await params).id, "Seller");
  const change = await reactivateSeller(sellerId);
  await audit(req, adminId, "seller.reactivate", sellerId, change);
  return ok({ status: "active" });
});
