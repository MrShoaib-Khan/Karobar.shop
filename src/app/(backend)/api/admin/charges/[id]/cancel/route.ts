import { ok, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/services/admin";
import { cancelCharge, serializeCharge } from "@/services/billing";

export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const id = toObjectId((await params).id, "Charge");
  const { before, after } = await cancelCharge(id);
  await audit(req, adminId, "charge.cancel", after.sellerId, { chargeId: id.toString(), description: after.description, amount: after.amount, before: { status: before.status }, after: { status: after.status } });
  return ok(serializeCharge(after));
});
