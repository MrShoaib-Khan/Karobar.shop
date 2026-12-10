import { ok, paginated, parseBody, parsePagination, parseQuery, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { audit, createInvite, inviteBaseUrl, listInvites, planDetails } from "@/services/admin";
import { inviteCreateSchema, invitesQuerySchema } from "@/validators/admin";

export const GET = withApi(async (req) => {
  await requireAdmin(req);
  const sp = req.nextUrl.searchParams;
  const page = parsePagination(sp);
  const { status = "all" } = parseQuery(sp, invitesQuerySchema.passthrough());
  const { items, total, counts } = await listInvites({ status, search: page.search, ...page }, inviteBaseUrl(req.nextUrl.origin));
  return ok({ ...paginated(items, total, page), counts });
});

/** Creates an invite on a Free or Custom plan and sends the link (SMS / email). */
export const POST = withApi(async (req) => {
  const { adminId } = await requireAdmin(req);
  const input = await parseBody(req, inviteCreateSchema);
  const result = await createInvite(input, adminId, inviteBaseUrl(req.nextUrl.origin));
  await audit(req, adminId, "invite.create", null, {
    inviteId: result.invite.id,
    businessName: input.businessName,
    phone: input.phone,
    email: input.email,
    plan: planDetails(result.invite.plan),
    sms: result.delivery.sms,
    email_sent: result.delivery.email,
  });
  return ok(result, 201);
});
