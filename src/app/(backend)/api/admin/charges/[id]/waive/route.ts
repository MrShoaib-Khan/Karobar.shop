import { ok, parseBody, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/services/admin";
import { serializeCharge, waiveCharge } from "@/services/billing";
import { reasonSchema } from "@/validators/admin";

export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const id = toObjectId((await params).id, "Charge");
  const { reason } = await parseBody(req, reasonSchema);
  const { before, after } = await waiveCharge(id, reason);
  await audit(req, adminId, "charge.waive", after.sellerId, { chargeId: id.toString(), description: after.description, amount: after.amount, reason, before: { status: before.status }, after: { status: after.status } });
  return ok(serializeCharge(after));
});
