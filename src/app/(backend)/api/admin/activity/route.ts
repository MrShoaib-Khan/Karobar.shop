import { ok, paginated, parsePagination, parseQuery, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { listActivity } from "@/services/admin";
import { activityQuerySchema } from "@/validators/admin";

/** GET ?adminId=&sellerId=&action=(group: switch|plan|invite|charge|invoice|account, or an exact action)&page= */
export const GET = withApi(async (req) => {
  await requireAdmin(req);
  const sp = req.nextUrl.searchParams;
  const page = parsePagination(sp, { limit: 30 });
  const filters = parseQuery(sp, activityQuerySchema.passthrough());
  const { items, total, admins } = await listActivity({ ...filters, ...page });
  return ok({ ...paginated(items, total, page), admins });
});
