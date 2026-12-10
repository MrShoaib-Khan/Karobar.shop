import { ok, parseBody, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { audit, processAccountDeletion } from "@/services/admin";
import { deletionSchema } from "@/validators/admin";

/** Processes an account-deletion request: anonymises personal data, keeps financial records. */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const sellerId = toObjectId((await params).id, "Seller");
  const { confirmBusinessName } = await parseBody(req, deletionSchema);
  const counts = await processAccountDeletion(sellerId, confirmBusinessName);
  await audit(req, adminId, "seller.delete", sellerId, { businessName: confirmBusinessName, ...counts });
  return ok({ deleted: true, counts });
});
