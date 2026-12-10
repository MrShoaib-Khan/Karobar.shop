import { ok, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import User from "@/models/User";

/** The real admin behind the session (also while viewing a seller). */
export const GET = withApi(async (req) => {
  const { admin, impersonating, session } = await requireAdmin(req);
  const seller = impersonating ? await User.findById(session.userId, { businessName: 1, fullName: 1 }).lean() : null;
  return ok({
    admin: { id: admin._id.toString(), fullName: admin.fullName, email: admin.email ?? null },
    viewing: seller ? { id: seller._id.toString(), businessName: seller.businessName || seller.fullName } : null,
  });
});
