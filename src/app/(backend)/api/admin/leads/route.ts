import { ok, paginated, parsePagination, parseQuery, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { listLeads } from "@/services/admin";
import { leadsQuerySchema } from "@/validators/admin";

/** GET /api/admin/leads?status=new|contacted|converted|lost&search= — landing-page enquiries, newest first. */
export const GET = withApi(async (req) => {
  await requireAdmin(req);
  const sp = req.nextUrl.searchParams;
  const page = parsePagination(sp);
  const { status = "all" } = parseQuery(sp, leadsQuerySchema.passthrough());
  const { items, total, counts } = await listLeads({ status, search: page.search, page: page.page, limit: page.limit });
  return ok({ ...paginated(items, total, page), counts });
});
