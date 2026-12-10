/**
 * Seller plans with history. Every change is a new PricingPlan document (version n+1);
 * the previous version keeps its dates (`validUntil` = when the next one started).
 * - Default: the change starts with the next billing month (saved as `scheduled`, activated by
 *   the monthly cron or the next read after its start).
 * - "Apply now": starts immediately.
 * A seller with no plan is on the Free plan.
 */
import { Types, type ClientSession } from "mongoose";

import { notFound } from "@/lib/api/errors";
import { connectDB } from "@/lib/db";
import PricingPlan, { FREE_PLAN_TERMS, type IPlanTerms, type IPricingPlan } from "@/models/PricingPlan";
import User from "@/models/User";

import { nextPeriodStart } from "./period";

export type PlanVersion = Pick<
  IPricingPlan,
  | "_id"
  | "sellerId"
  | "planType"
  | "commissionPercent"
  | "monthlyFee"
  | "aiFeePerOrder"
  | "shippingMarkupPercent"
  | "freeOrdersPerMonth"
  | "notes"
  | "isActive"
  | "agreedAt"
  | "validFrom"
  | "validUntil"
  | "version"
  | "scheduled"
  | "cancelledAt"
  | "changeNote"
  | "createdAt"
  | "createdBy"
>;

export const TERM_FIELDS = ["planType", "commissionPercent", "monthlyFee", "aiFeePerOrder", "shippingMarkupPercent", "freeOrdersPerMonth"] as const;

export function termsOf(p: (Omit<Partial<IPlanTerms>, "notes"> & { notes?: string | null }) | null | undefined): IPlanTerms {
  if (!p || p.planType === "free") return { ...FREE_PLAN_TERMS, ...(p?.notes ? { notes: p.notes } : {}) };
  return {
    planType: "custom",
    commissionPercent: p.commissionPercent ?? 0,
    monthlyFee: p.monthlyFee ?? 0,
    aiFeePerOrder: p.aiFeePerOrder ?? 0,
    shippingMarkupPercent: p.shippingMarkupPercent ?? 0,
    freeOrdersPerMonth: p.freeOrdersPerMonth ?? 0,
    ...(p.notes ? { notes: p.notes } : {}),
  };
}

/** The plan version in force at `t` (null → Free). Ignores withdrawn scheduled changes. */
export function planAt<T extends Pick<PlanVersion, "validFrom" | "validUntil" | "cancelledAt" | "version">>(versions: T[], t: Date): T | null {
  let best: T | null = null;
  for (const v of versions) {
    if (v.cancelledAt) continue;
    if (v.validFrom > t) continue;
    if (v.validUntil && v.validUntil <= t) continue;
    if (!best || v.validFrom > best.validFrom || (v.validFrom.getTime() === best.validFrom.getTime() && (v.version ?? 0) > (best.version ?? 0))) best = v;
  }
  return best;
}

const oid = (id: Types.ObjectId | string) => (typeof id === "string" ? new Types.ObjectId(id) : id);

/** All versions for a seller, newest first (incl. a pending scheduled change). */
export async function planHistory(sellerId: Types.ObjectId | string): Promise<PlanVersion[]> {
  await connectDB();
  return PricingPlan.find({ sellerId: oid(sellerId) }).sort({ version: -1, validFrom: -1 }).lean<PlanVersion[]>();
}

/**
 * Makes due scheduled plans the active one (idempotent). Called by the monthly cron and
 * before plans are read in the admin, so a change never waits for the cron.
 */
export async function activateDuePlans(now = new Date(), sellerId?: Types.ObjectId | string): Promise<number> {
  await connectDB();
  const due = await PricingPlan.find({ scheduled: true, cancelledAt: null, validFrom: { $lte: now }, ...(sellerId ? { sellerId: oid(sellerId) } : {}) })
    .sort({ validFrom: 1 })
    .lean<PlanVersion[]>();
  let activated = 0;
  for (const plan of due) {
    const session = await PricingPlan.startSession();
    try {
      await session.withTransaction(async () => {
        await PricingPlan.updateMany(
          { sellerId: plan.sellerId, isActive: true, _id: { $ne: plan._id } },
          [{ $set: { isActive: false, validUntil: { $cond: [{ $or: [{ $eq: ["$validUntil", null] }, { $gt: ["$validUntil", plan.validFrom] }] }, plan.validFrom, "$validUntil"] } } }],
          { session, updatePipeline: true }
        );
        const res = await PricingPlan.updateOne({ _id: plan._id, scheduled: true }, { $set: { scheduled: false, isActive: true } }, { session });
        activated += res.modifiedCount;
      });
    } finally {
      await session.endSession();
    }
  }
  return activated;
}

export interface PlanChangeInput extends IPlanTerms {
  applyNow: boolean;
  agreedAt?: Date | null;
  validUntil?: Date | null;
  changeNote?: string | null;
}

/**
 * Saves a new plan version. Returns the new version and the one it replaces (for the audit log).
 * A pending scheduled change is withdrawn by any newer change.
 */
export async function changePlan(
  sellerId: Types.ObjectId,
  input: PlanChangeInput,
  adminId: Types.ObjectId,
  now = new Date()
): Promise<{ plan: PlanVersion; previous: PlanVersion | null; effectiveFrom: Date }> {
  await connectDB();
  const seller = await User.findOne({ _id: sellerId, role: "seller" }).select("_id").lean();
  if (!seller) throw notFound("Seller not found");
  await activateDuePlans(now, sellerId);

  const terms = termsOf(input);
  const effectiveFrom = input.applyNow ? now : nextPeriodStart(now);
  const result: { plan?: PlanVersion; previous: PlanVersion | null } = { previous: null };

  const session = await PricingPlan.startSession();
  try {
    await session.withTransaction(async (s: ClientSession) => {
      const current = await PricingPlan.findOne({ sellerId, isActive: true }).session(s).lean<PlanVersion>();
      result.previous = current ?? null;
      const last = await PricingPlan.findOne({ sellerId }).sort({ version: -1 }).session(s).lean<PlanVersion>();
      // Any change replaces a pending scheduled one.
      await PricingPlan.updateMany({ sellerId, scheduled: true, cancelledAt: null }, { $set: { cancelledAt: now } }, { session: s });

      if (input.applyNow && current) {
        await PricingPlan.updateOne({ _id: current._id }, { $set: { isActive: false, validUntil: now, updatedBy: adminId } }, { session: s });
      } else if (!input.applyNow && current && (!current.validUntil || current.validUntil > effectiveFrom)) {
        // Current plan runs until the new one starts.
        await PricingPlan.updateOne({ _id: current._id }, { $set: { validUntil: effectiveFrom, updatedBy: adminId } }, { session: s });
      }

      const activeNow = input.applyNow;
      const [created] = await PricingPlan.create(
        [
          {
            sellerId,
            ...terms,
            isActive: activeNow,
            scheduled: !activeNow,
            agreedAt: input.agreedAt ?? now,
            validFrom: effectiveFrom,
            validUntil: input.validUntil ?? null,
            version: (last?.version ?? 0) + 1,
            changeNote: input.changeNote || null,
            createdBy: adminId,
            updatedBy: adminId,
          },
        ],
        { session: s }
      );
      result.plan = created.toObject() as PlanVersion;
    });
  } finally {
    await session.endSession();
  }
  return { plan: result.plan!, previous: result.previous, effectiveFrom };
}

/** Withdraws a pending scheduled change (the current plan then runs on with its own end date). */
export async function cancelScheduledPlan(sellerId: Types.ObjectId, now = new Date()): Promise<PlanVersion | null> {
  await connectDB();
  const pending = await PricingPlan.findOneAndUpdate(
    { sellerId, scheduled: true, cancelledAt: null, validFrom: { $gt: now } },
    { $set: { cancelledAt: now } },
    { returnDocument: "after" }
  ).lean<PlanVersion>();
  if (!pending) throw notFound("There is no upcoming plan change");
  // Restore the current plan's end date if it was only cut short for the withdrawn change.
  await PricingPlan.updateOne({ sellerId, isActive: true, validUntil: pending.validFrom }, { $set: { validUntil: null } });
  return pending;
}
