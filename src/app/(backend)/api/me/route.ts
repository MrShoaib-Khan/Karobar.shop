import { ok, unauthorized, withApi } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import User, { serializeUser } from "@/models/User";

/** Current user + business profile, and who is impersonating (if anyone). */
export const GET = withApi(async (req) => {
  const session = await getSession(req);
  if (!session) throw unauthorized();

  await connectDB();
  const user = await User.findById(session.userId).lean();
  if (!user || !user.isActive) throw unauthorized("Your session has ended. Please log in again.");

  let impersonating: { adminId: string; adminName: string } | null = null;
  if (session.impersonatorId) {
    const admin = await User.findById(session.impersonatorId).select("fullName role").lean();
    if (!admin || admin.role !== "admin") throw unauthorized("Your session has ended. Please log in again.");
    impersonating = { adminId: admin._id.toString(), adminName: admin.fullName };
  }

  return ok({ user: serializeUser(user), impersonating, sessionExpiresAt: session.expiresAt.toISOString() });
});
