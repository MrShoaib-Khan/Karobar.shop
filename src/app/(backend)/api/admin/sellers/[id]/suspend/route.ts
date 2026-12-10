import { ok, parseBody, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { audit, suspendSeller } from "@/services/admin";
import { suspendSchema } from "@/validators/admin";

/** Blocks the seller's logins and API access (and any open impersonation of them). */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const sellerId = toObjectId((await params).id, "Seller");
  const { reason } = await parseBody(req, suspendSchema);
  const change = await suspendSeller(sellerId, reason);
  await audit(req, adminId, "seller.suspend", sellerId, { ...change, reason });
  return ok({ status: "suspended" });
});
