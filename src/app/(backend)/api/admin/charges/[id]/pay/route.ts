import { ok, parseBody, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/services/admin";
import { markChargePaid, serializeCharge } from "@/services/billing";
import { chargePaySchema } from "@/validators/admin";

export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const id = toObjectId((await params).id, "Charge");
  const input = await parseBody(req, chargePaySchema);
  const { before, after } = await markChargePaid(id, input);
  await audit(req, adminId, "charge.paid", after.sellerId, {
    chargeId: id.toString(),
    description: after.description,
    amount: after.amount,
    before: { status: before.status },
    after: { status: after.status, method: after.method, reference: after.reference, paidAt: after.paidAt?.toISOString() },
  });
  return ok(serializeCharge(after));
});
