import { ok, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { searchSellers } from "@/services/admin";

/** Quick switcher: GET ?q= (empty → the sellers you opened last). */
export const GET = withApi(async (req) => {
  const { adminId } = await requireAdmin(req);
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 80);
  return ok(await searchSellers(q, adminId));
});
