import { ok, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { getOverview } from "@/services/admin";

export const GET = withApi(async (req) => {
  await requireAdmin(req);
  return ok(await getOverview());
});
