/**
 * Admin invites: create (free or custom plan), send the link by SMS / email, copy / WhatsApp share,
 * resend, revoke. Sign-up through `/auth/register?invite=<token>` applies the plan (services/invites.ts).
 */
import type { Types } from "mongoose";

import { conflict, notFound } from "@/lib/api/errors";
import { decrypt, encrypt, hashToken, randomToken } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { escapeRegex } from "@/lib/api";
import Invite, { type IInvite } from "@/models/Invite";
import User from "@/models/User";
import { termsOf } from "@/services/billing/plans";
import type { InviteCreateInput } from "@/validators/admin";

import { deliver, whatsappLink, type Delivery } from "./messaging";
import { linkLeadToInvite } from "./leads";

const DAY = 86_400_000;

export function inviteBaseUrl(requestOrigin?: string | null): string {
  const fromEnv = process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  return (fromEnv || requestOrigin || "http://localhost:3000").replace(/\/+$/, "");
}

export const inviteLink = (base: string, token: string) => `${base}/auth/register?invite=${encodeURIComponent(token)}`;

function inviteText(invite: Pick<IInvite, "fullName" | "businessName" | "message" | "expiresAt">, link: string): string {
  const hello = invite.fullName ? `Assalam o Alaikum ${invite.fullName.split(" ")[0]}!` : "Assalam o Alaikum!";
  const until = invite.expiresAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Karachi" });
  const note = invite.message ? ` ${invite.message}` : "";
  return `${hello} You're invited to run ${invite.businessName} on Karobar.shop.${note} Create your account here: ${link} (link works until ${until}).`;
}

export function effectiveInviteStatus(i: Pick<IInvite, "status" | "expiresAt">, now = new Date()): IInvite["status"] {
  return i.status === "pending" && i.expiresAt <= now ? "expired" : i.status;
}

async function assertContactsFree(phone: string | null, email: string | null, exceptInviteId?: Types.ObjectId) {
  const or = [...(phone ? [{ phoneNumber: phone }] : []), ...(email ? [{ email }] : [])];
  if (or.length) {
    const user = await User.findOne({ $or: or }).select("phoneNumber email businessName").lean();
    if (user) {
      const field = phone && user.phoneNumber === phone ? "phone" : "email";
      throw Object.assign(conflict(`${user.businessName || "Someone"} already has an account with this ${field === "phone" ? "number" : "email"}.`, "ALREADY_REGISTERED"), {
        errors: { [field]: ["Already has an account"] },
      });
    }
  }
  const inviteOr = [...(phone ? [{ phone }] : []), ...(email ? [{ email }] : [])];
  if (inviteOr.length) {
    const pending = await Invite.findOne({ status: "pending", expiresAt: { $gt: new Date() }, $or: inviteOr, ...(exceptInviteId ? { _id: { $ne: exceptInviteId } } : {}) })
      .select("businessName")
      .lean();
    if (pending) throw conflict(`There's already an open invite for ${pending.businessName} with these details. Resend it instead.`, "INVITE_PENDING");
  }
}

export interface InviteResult {
  invite: InviteDTO;
  link: string;
  delivery: Delivery;
}

export async function createInvite(input: InviteCreateInput, adminId: Types.ObjectId, base: string, now = new Date()): Promise<InviteResult> {
  await connectDB();
  await assertContactsFree(input.phone, input.email);
  const token = randomToken();
  const terms = termsOf(input.plan);
  const doc = await Invite.create({
    businessName: input.businessName,
    fullName: input.fullName,
    phone: input.phone,
    email: input.email,
    message: input.message,
    tokenHash: hashToken(token),
    tokenEncrypted: encrypt(token),
    expiresAt: new Date(now.getTime() + input.expiresInDays * DAY),
    invitedBy: adminId,
    plan: { ...terms, notes: input.plan.notes ?? undefined },
    planAgreedAt: input.agreedAt,
    planValidUntil: input.validUntil,
    leadId: input.leadId ?? null,
  });
  if (input.leadId) await linkLeadToInvite(input.leadId, doc._id, now);
  const link = inviteLink(base, token);
  const delivery = await sendInvite(doc.toObject() as IInvite, link, input.send);
  const fresh = await Invite.findById(doc._id).lean<IInvite>();
  return { invite: serializeInvite(fresh!, link, now), link, delivery };
}

async function sendInvite(invite: IInvite, link: string, channels: { sms: boolean; email: boolean }): Promise<Delivery> {
  const text = inviteText(invite, link);
  const delivery = await deliver({ phone: invite.phone, email: invite.email }, { subject: `Your Karobar.shop invite for ${invite.businessName}`, text }, channels);
  const via = [...(delivery.sms === "sent" ? ["sms"] : []), ...(delivery.email === "sent" ? ["email"] : [])];
  if (via.length) await Invite.updateOne({ _id: invite._id }, { $set: { sentVia: via, lastSentAt: new Date() }, $inc: { sendCount: 1 } });
  return delivery;
}

function plainToken(invite: IInvite): string | null {
  if (!invite.tokenEncrypted) return null;
  try {
    return decrypt(invite.tokenEncrypted);
  } catch {
    return null;
  }
}

/** Sends the link again. An expired invite gets a fresh expiry date (same link). */
export async function resendInvite(id: Types.ObjectId, channels: { sms: boolean; email: boolean }, base: string, now = new Date()): Promise<InviteResult> {
  await connectDB();
  const invite = await Invite.findById(id).select("+tokenEncrypted").lean<IInvite>();
  if (!invite) throw notFound("Invite not found");
  const status = effectiveInviteStatus(invite, now);
  if (status === "accepted") throw conflict("This invite was already used.", "INVITE_USED");
  if (status === "revoked") throw conflict("This invite was revoked. Create a new one instead.", "INVITE_REVOKED");
  await assertContactsFree(invite.phone ?? null, invite.email ?? null, invite._id);

  let token = plainToken(invite);
  const set: Record<string, unknown> = {};
  if (!token) {
    token = randomToken();
    set.tokenHash = hashToken(token);
    set.tokenEncrypted = encrypt(token);
  }
  if (status === "expired") {
    set.status = "pending";
    set.expiresAt = new Date(now.getTime() + 14 * DAY);
  }
  if (Object.keys(set).length) await Invite.updateOne({ _id: invite._id }, { $set: set });
  const updated = (await Invite.findById(invite._id).lean<IInvite>())!;
  const link = inviteLink(base, token);
  const delivery = await sendInvite(updated, link, channels);
  return { invite: serializeInvite((await Invite.findById(invite._id).lean<IInvite>())!, link, now), link, delivery };
}

export async function revokeInvite(id: Types.ObjectId): Promise<IInvite> {
  await connectDB();
  const invite = await Invite.findOneAndUpdate({ _id: id, status: "pending" }, { $set: { status: "revoked", revokedAt: new Date() } }, { returnDocument: "after" }).lean<IInvite>();
  if (!invite) {
    const exists = await Invite.exists({ _id: id });
    if (!exists) throw notFound("Invite not found");
    throw conflict("Only open invites can be revoked.", "INVITE_CLOSED");
  }
  return invite;
}

export interface InviteDTO {
  id: string;
  businessName: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  message: string | null;
  status: IInvite["status"];
  plan: ReturnType<typeof termsOf>;
  planAgreedAt: string | null;
  planValidUntil: string | null;
  expiresAt: string;
  createdAt: string;
  acceptedAt: string | null;
  acceptedSeller: { id: string; businessName: string } | null;
  lastSentAt: string | null;
  sentVia: string[];
  sendCount: number;
  /** Only for open invites. */
  link: string | null;
  whatsappUrl: string | null;
}

export function serializeInvite(i: IInvite, link: string | null, now = new Date(), acceptedSeller: { id: string; businessName: string } | null = null): InviteDTO {
  const status = effectiveInviteStatus(i, now);
  const open = status === "pending";
  return {
    id: i._id.toString(),
    businessName: i.businessName,
    fullName: i.fullName ?? null,
    phone: i.phone ?? null,
    email: i.email ?? null,
    message: i.message ?? null,
    status,
    plan: { ...termsOf(i.plan), ...(i.plan?.notes ? { notes: i.plan.notes } : {}) },
    planAgreedAt: i.planAgreedAt?.toISOString() ?? null,
    planValidUntil: i.planValidUntil?.toISOString() ?? null,
    expiresAt: i.expiresAt.toISOString(),
    createdAt: i.createdAt.toISOString(),
    acceptedAt: i.acceptedAt?.toISOString() ?? null,
    acceptedSeller: acceptedSeller ?? (i.acceptedUserId ? { id: i.acceptedUserId.toString(), businessName: i.businessName } : null),
    lastSentAt: i.lastSentAt?.toISOString() ?? null,
    sentVia: i.sentVia ?? [],
    sendCount: i.sendCount ?? 0,
    link: open ? link : null,
    whatsappUrl: open && link ? whatsappLink(i.phone, inviteText(i, link)) : null,
  };
}

export async function listInvites(
  filters: { status?: string; search?: string; page: number; limit: number; skip: number },
  base: string,
  now = new Date()
) {
  await connectDB();
  const q: Record<string, unknown> = {};
  if (filters.status === "pending") Object.assign(q, { status: "pending", expiresAt: { $gt: now } });
  else if (filters.status === "expired") q.$or = [{ status: "expired" }, { status: "pending", expiresAt: { $lte: now } }];
  else if (filters.status && filters.status !== "all") q.status = filters.status;
  if (filters.search) {
    const re = new RegExp(escapeRegex(filters.search), "i");
    const digits = filters.search.replace(/\D/g, "");
    const or: Record<string, unknown>[] = [{ businessName: re }, { fullName: re }, { email: re }];
    if (digits.length >= 4) or.push({ phone: new RegExp(escapeRegex(digits.replace(/^0/, ""))) });
    q.$and = [...((q.$and as unknown[]) ?? []), { $or: or }];
  }
  const [rows, total, counts] = await Promise.all([
    Invite.find(q).select("+tokenEncrypted").sort({ createdAt: -1 }).skip(filters.skip).limit(filters.limit).lean<IInvite[]>(),
    Invite.countDocuments(q),
    Invite.aggregate<{ _id: string; n: number }>([
      { $project: { s: { $cond: [{ $and: [{ $eq: ["$status", "pending"] }, { $lte: ["$expiresAt", now] }] }, "expired", "$status"] } } },
      { $group: { _id: "$s", n: { $sum: 1 } } },
    ]),
  ]);
  const accepted = rows.filter((r) => r.acceptedUserId).map((r) => r.acceptedUserId!);
  const sellers = accepted.length ? await User.find({ _id: { $in: accepted } }, { businessName: 1, fullName: 1 }).lean() : [];
  const sellerMap = new Map(sellers.map((s) => [s._id.toString(), { id: s._id.toString(), businessName: s.businessName || s.fullName }]));
  const items = rows.map((r) => {
    const token = effectiveInviteStatus(r, now) === "pending" ? plainToken(r) : null;
    return serializeInvite(r, token ? inviteLink(base, token) : null, now, r.acceptedUserId ? sellerMap.get(r.acceptedUserId.toString()) ?? null : null);
  });
  const countMap = Object.fromEntries(counts.map((c) => [c._id, c.n]));
  return { items, total, counts: { pending: countMap.pending ?? 0, accepted: countMap.accepted ?? 0, expired: countMap.expired ?? 0, revoked: countMap.revoked ?? 0 } };
}

