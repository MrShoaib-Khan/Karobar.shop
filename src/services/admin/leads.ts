/**
 * Admin → Leads: businesses that asked about pricing on the landing page.
 * new → contacted (the founder called them or sent an invite) → converted (signed up from the
 * invite), or lost. Sending an invite from a lead links the two; accepting it converts the lead.
 */
import { Types, type ClientSession } from "mongoose";

import type { LeadStatus } from "@/constants/leads";
import { escapeRegex } from "@/lib/api";
import { notFound } from "@/lib/api/errors";
import { connectDB } from "@/lib/db";
import Invite, { type IInvite } from "@/models/Invite";
import { Lead, type ILead } from "@/models/Lead";
import type { LeadUpdateInput } from "@/validators/admin";

export interface LeadDTO {
  id: string;
  name: string;
  phone: string;
  businessName: string | null;
  city: string | null;
  message: string | null;
  status: LeadStatus;
  note: string | null;
  source: string;
  createdAt: string;
  contactedAt: string | null;
  convertedAt: string | null;
  sellerId: string | null;
  /** The invite sent from this lead, if any. */
  invite: { id: string; status: IInvite["status"] } | null;
}

const iso = (d?: Date | null) => (d ? new Date(d).toISOString() : null);

function toLeadDTO(l: ILead, invite?: Pick<IInvite, "_id" | "status"> | null): LeadDTO {
  return {
    id: l._id.toString(),
    name: l.name,
    phone: l.phone,
    businessName: l.businessName ?? null,
    city: l.city ?? null,
    message: l.message ?? null,
    status: (l.status as string) === "won" ? "converted" : l.status,
    note: l.note ?? null,
    source: l.source,
    createdAt: iso(l.createdAt)!,
    contactedAt: iso(l.contactedAt),
    convertedAt: iso(l.convertedAt),
    sellerId: l.sellerId ? l.sellerId.toString() : null,
    invite: invite ? { id: invite._id.toString(), status: invite.status } : null,
  };
}

export async function listLeads(q: { status?: "all" | LeadStatus; search?: string; page: number; limit: number }) {
  await connectDB();
  const filter: Record<string, unknown> = {};
  if (q.status && q.status !== "all") filter.status = q.status === "converted" ? { $in: ["converted", "won"] } : q.status;
  const search = q.search?.trim();
  if (search) {
    const re = new RegExp(escapeRegex(search), "i");
    const digits = search.replace(/\D/g, "");
    filter.$or = [{ name: re }, { businessName: re }, { city: re }, ...(digits.length >= 4 ? [{ phone: new RegExp(escapeRegex(digits.replace(/^0/, ""))) }] : [])];
  }
  const [rows, total, grouped] = await Promise.all([
    Lead.find(filter).sort({ createdAt: -1, _id: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean<ILead[]>(),
    Lead.countDocuments(filter),
    Lead.aggregate<{ _id: string; n: number }>([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  const inviteIds = rows.map((l) => l.inviteId).filter((id): id is Types.ObjectId => Boolean(id));
  const invites = inviteIds.length ? await Invite.find({ _id: { $in: inviteIds } }, { status: 1 }).lean<Pick<IInvite, "_id" | "status">[]>() : [];
  const byId = new Map(invites.map((i) => [i._id.toString(), i]));
  const counts: Record<LeadStatus, number> = { new: 0, contacted: 0, converted: 0, lost: 0 };
  for (const g of grouped) {
    const key = (g._id === "won" ? "converted" : g._id) as LeadStatus;
    if (key in counts) counts[key] += g.n;
  }
  return { items: rows.map((l) => toLeadDTO(l, l.inviteId ? byId.get(l.inviteId.toString()) : null)), total, counts };
}

async function loadLead(id: string): Promise<ILead> {
  if (!Types.ObjectId.isValid(id)) throw notFound("Lead not found");
  const lead = await Lead.findById(id).lean<ILead>();
  if (!lead) throw notFound("Lead not found");
  return lead;
}

export async function getLead(id: string): Promise<LeadDTO> {
  await connectDB();
  const lead = await loadLead(id);
  const invite = lead.inviteId ? await Invite.findById(lead.inviteId, { status: 1 }).lean<Pick<IInvite, "_id" | "status">>() : null;
  return toLeadDTO(lead, invite);
}

export async function updateLead(id: string, input: LeadUpdateInput, now = new Date()): Promise<LeadDTO> {
  await connectDB();
  const lead = await loadLead(id);
  const $set: Record<string, unknown> = {};
  if (input.status !== undefined) {
    $set.status = input.status;
    if (input.status === "contacted" && !lead.contactedAt) $set.contactedAt = now;
    if (input.status === "converted" && !lead.convertedAt) $set.convertedAt = now;
  }
  if (input.note !== undefined) $set.note = input.note || null;
  await Lead.updateOne({ _id: lead._id }, { $set });
  return getLead(id);
}

/** An invite was sent from this lead: link them and move a new lead to "contacted". */
export async function linkLeadToInvite(leadId: string, inviteId: Types.ObjectId, now = new Date()): Promise<void> {
  if (!Types.ObjectId.isValid(leadId)) return;
  await Lead.updateOne({ _id: new Types.ObjectId(leadId) }, { $set: { inviteId } });
  await Lead.updateOne({ _id: new Types.ObjectId(leadId), status: "new" }, { $set: { status: "contacted", contactedAt: now } });
}

/** Inside the sign-up transaction: the lead behind this invite became a seller. */
export async function convertLeadForInvite(invite: Pick<IInvite, "_id" | "leadId">, sellerId: Types.ObjectId, session: ClientSession, now = new Date()): Promise<void> {
  const filter = invite.leadId ? { _id: invite.leadId } : { inviteId: invite._id };
  await Lead.updateOne(filter, { $set: { status: "converted", convertedAt: now, sellerId, inviteId: invite._id } }, { session });
}
