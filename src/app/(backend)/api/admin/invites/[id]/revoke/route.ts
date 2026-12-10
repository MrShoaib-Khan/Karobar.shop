import { ok, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/services/admin";
import { revokeInvite } from "@/services/admin";

export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const id = toObjectId((await params).id, "Invite");
  const invite = await revokeInvite(id);
  await audit(req, adminId, "invite.revoke", null, { inviteId: id.toString(), businessName: invite.businessName, before: { status: "pending" }, after: { status: "revoked" } });
  return ok({ id: id.toString(), status: "revoked" });
});
