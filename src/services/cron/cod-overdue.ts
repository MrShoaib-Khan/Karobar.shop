/**
 * COD remittance overdue alerts (PLAN §4: "Overdue alert after the courier's payout cycle").
 *
 * A `cod_expected` ledger entry gets `dueAt = delivered + courier payout cycle` (Phase 3A). When
 * it is still `pending` (not fully remitted) after that, the seller gets one in-app notification
 * per run that lists every newly-overdue parcel. Each entry is alerted **once**: it is claimed by
 * writing `metadata.overdueNotifiedAt` in the same transaction as the notification, so two runs
 * at the same time can't both alert it, and a failed notification leaves it for the next run.
 */
import type { Types } from "mongoose";

import { COURIER_INFO, type Courier } from "@/constants/couriers";
import { connectDB } from "@/lib/db";
import { LedgerEntry } from "@/models/LedgerEntry";
import { Notification } from "@/models/Notification";
import { runInTransaction } from "@/services/inventory/transaction";
import { formatRs } from "@/services/orders/format";

export interface CodOverdueResult {
  /** Overdue entries found that had not been alerted yet. */
  found: number;
  /** Entries included in a notification in this run. */
  notified: number;
  /** Sellers notified. */
  sellers: number;
  failed: number;
}

interface OverdueRow {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  orderId?: Types.ObjectId | null;
  courier?: Courier | null;
  amount: number;
  settledAmount?: number;
  dueAt?: Date | null;
}

const courierName = (c?: Courier | null) => (c && COURIER_INFO[c] ? COURIER_INFO[c].name : "the courier");

const dayLabel = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Karachi" });

export async function notifyOverdueCod(options: { now?: Date; limit?: number } = {}): Promise<CodOverdueResult> {
  await connectDB();
  const now = options.now ?? new Date();
  const result: CodOverdueResult = { found: 0, notified: 0, sellers: 0, failed: 0 };

  const rows = await LedgerEntry.find(
    {
      type: "cod_expected",
      status: "pending",
      dueAt: { $ne: null, $lte: now },
      "metadata.overdueNotifiedAt": { $exists: false },
      $expr: { $lt: [{ $ifNull: ["$settledAmount", 0] }, "$amount"] },
    },
    { sellerId: 1, orderId: 1, courier: 1, amount: 1, settledAmount: 1, dueAt: 1 }
  )
    .sort({ dueAt: 1 })
    .limit(options.limit ?? 2000)
    .lean<OverdueRow[]>();
  result.found = rows.length;

  const bySeller = new Map<string, OverdueRow[]>();
  for (const r of rows) {
    const key = r.sellerId.toString();
    bySeller.set(key, [...(bySeller.get(key) ?? []), r]);
  }

  for (const entries of bySeller.values()) {
    try {
      const claimed = await runInTransaction(async (session) => {
        const mine: OverdueRow[] = [];
        for (const e of entries) {
          const res = await LedgerEntry.updateOne(
            { _id: e._id, "metadata.overdueNotifiedAt": { $exists: false } },
            [{ $set: { metadata: { $mergeObjects: [{ $ifNull: ["$metadata", {}] }, { overdueNotifiedAt: now }] } } }],
            { session, updatePipeline: true }
          );
          if (res.modifiedCount) mine.push(e);
        }
        if (!mine.length) return mine;

        const outstanding = mine.reduce((n, e) => n + (e.amount - (e.settledAmount ?? 0)), 0);
        const perCourier = new Map<string, number>();
        for (const e of mine) perCourier.set(courierName(e.courier), (perCourier.get(courierName(e.courier)) ?? 0) + 1);
        const couriers = [...perCourier.entries()].map(([name, n]) => `${name} (${n})`).join(", ");
        const oldest = mine.reduce((d, e) => (e.dueAt && e.dueAt < d ? e.dueAt : d), now);
        const parcels = mine.length === 1 ? "1 COD payment is late" : `${mine.length} COD payments are late`;

        await Notification.create(
          [
            {
              sellerId: mine[0].sellerId,
              type: "cod_overdue",
              severity: "warning",
              title: `${parcels} — ${formatRs(outstanding)}`,
              body: `Still with ${couriers}. Due since ${dayLabel(oldest)}. Check your courier statement or ask them for the payment.`,
              link: "/dashboard/payments?tab=cod",
              data: { entryIds: mine.map((e) => e._id.toString()), orderIds: mine.flatMap((e) => (e.orderId ? [e.orderId.toString()] : [])), outstanding },
              dedupeKey: `cod_overdue:${mine[0]._id.toString()}`,
            },
          ],
          { session }
        );
        return mine;
      });
      if (claimed.length) {
        result.notified += claimed.length;
        result.sellers += 1;
      }
    } catch (error) {
      result.failed += entries.length;
      console.error("[cron:cod-overdue] seller batch failed:", error instanceof Error ? error.message : error);
    }
  }
  return result;
}
