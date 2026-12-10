import { ok, parseBody, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { audit, getLead, updateLead } from "@/services/admin";
import { leadUpdateSchema } from "@/validators/admin";

export const GET = withApi<{ id: string }>(async (req, { params }) => {
  await requireAdmin(req);
  return ok(await getLead((await params).id));
});

/** PATCH { status?, note? } — e.g. mark a lead contacted or not interested. */
export const PATCH = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const { id } = await params;
  const input = await parseBody(req, leadUpdateSchema);
  const before = await getLead(id);
  const lead = await updateLead(id, input);
  await audit(req, adminId, "lead.update", null, { leadId: id, name: lead.name, before: { status: before.status }, after: { status: lead.status }, ...(input.note !== undefined ? { note: true } : {}) });
  return ok(lead);
});
