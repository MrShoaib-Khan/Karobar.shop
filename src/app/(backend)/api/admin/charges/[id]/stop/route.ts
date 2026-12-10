import { ok, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/services/admin";
import { serializeCharge, stopRecurringCharge } from "@/services/billing";

/** Stops a monthly charge from repeating. */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const id = toObjectId((await params).id, "Charge");
  const root = await stopRecurringCharge(id);
  await audit(req, adminId, "charge.update", root.sellerId, { chargeId: root._id.toString(), description: root.description, before: { repeating: true }, after: { repeating: false } });
  return ok(serializeCharge(root));
});
