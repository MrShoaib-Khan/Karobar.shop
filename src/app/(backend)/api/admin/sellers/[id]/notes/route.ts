import { ok, parseBody, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import User from "@/models/User";
import { audit } from "@/services/admin";
import { notFound } from "@/lib/api/errors";
import { noteSchema } from "@/validators/admin";

/** Private admin note on a seller (kept in the activity log). */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const sellerId = toObjectId((await params).id, "Seller");
  const { text } = await parseBody(req, noteSchema);
  if (!(await User.exists({ _id: sellerId, role: "seller" }))) throw notFound("Seller not found");
  const entry = await audit(req, adminId, "seller.note", sellerId, { text });
  return ok({ id: entry._id.toString(), at: entry.at.toISOString(), text }, 201);
});
