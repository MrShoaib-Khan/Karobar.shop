import { ok, parseBody, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { audit, inviteBaseUrl, resendInvite } from "@/services/admin";
import { inviteResendSchema } from "@/validators/admin";

export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const id = toObjectId((await params).id, "Invite");
  const { send } = await parseBody(req, inviteResendSchema);
  const result = await resendInvite(id, send, inviteBaseUrl(req.nextUrl.origin));
  await audit(req, adminId, "invite.resend", null, { inviteId: id.toString(), businessName: result.invite.businessName, sms: result.delivery.sms, email_sent: result.delivery.email });
  return ok(result);
});
