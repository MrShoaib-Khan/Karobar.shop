import { ok, paginated, parsePagination, parseQuery, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { listSellers } from "@/services/admin";
import { sellersQuerySchema } from "@/validators/admin";

/** GET ?search=&plan=free|custom&status=&onboarding=done|pending&overdue=1&sort=&page=&limit= */
export const GET = withApi(async (req) => {
  await requireAdmin(req);
  const sp = req.nextUrl.searchParams;
  const page = parsePagination(sp);
  const filters = parseQuery(sp, sellersQuerySchema.passthrough());
  const { items, total } = await listSellers({ ...filters, ...page });
  return ok(paginated(items, total, page));
});
