import { ok, parseBody, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { audit, getSellerPlans, planDetails } from "@/services/admin";
import { cancelScheduledPlan, changePlan, termsOf } from "@/services/billing";
import { planChangeSchema } from "@/validators/admin";

/** Current plan, upcoming change and history. */
export const GET = withApi<{ id: string }>(async (req, { params }) => {
  await requireAdmin(req);
  const sellerId = toObjectId((await params).id, "Seller");
  return ok(await getSellerPlans(sellerId));
});

/** New plan version: from next month (default) or now (`applyNow`). */
export const PUT = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const sellerId = toObjectId((await params).id, "Seller");
  const input = await parseBody(req, planChangeSchema);
  const { plan, previous, effectiveFrom } = await changePlan(sellerId, { ...termsOf(input), notes: input.notes ?? undefined, applyNow: input.applyNow, agreedAt: input.agreedAt, validUntil: input.validUntil, changeNote: input.changeNote }, adminId);
  await audit(req, adminId, input.applyNow ? "plan.update" : "plan.schedule", sellerId, {
    before: planDetails(previous),
    after: planDetails(plan),
    effectiveFrom: effectiveFrom.toISOString(),
    applyNow: input.applyNow,
    version: plan.version,
    note: input.changeNote,
  });
  return ok(await getSellerPlans(sellerId));
});

/** Withdraws the upcoming (scheduled) plan change. */
export const DELETE = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const sellerId = toObjectId((await params).id, "Seller");
  const withdrawn = await cancelScheduledPlan(sellerId);
  await audit(req, adminId, "plan.cancel_scheduled", sellerId, { withdrawn: planDetails(withdrawn), from: withdrawn?.validFrom.toISOString() });
  return ok(await getSellerPlans(sellerId));
});
