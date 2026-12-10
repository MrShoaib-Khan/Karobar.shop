/**
 * Seller confirmation SLA (PLAN §4): an order still `pending` after its `confirmBy` time is
 * cancelled automatically — through the order service, so stock goes back on the shelf and a
 * prepaid order gets a pending refund record (refunds service) — and the seller is notified.
 *
 * `confirmBy` is set when the order is created from the seller's `confirmSlaHours` (default 24h).
 * Sellers who switched `autoCancelUnconfirmed` off are skipped. Safe to run any number of times:
 * a cancelled order is no longer `pending`, and the notification has a dedupe key.
 */
import { Types } from "mongoose";

import { DEFAULT_CONFIRM_SLA_HOURS } from "@/constants/orders";
import { isHttpError } from "@/lib/api";
import { SYSTEM_ACTOR } from "@/lib/audit";
import { connectDB } from "@/lib/db";
import { Notification } from "@/models/Notification";
import { Order } from "@/models/Order";
import { User } from "@/models/User";
import { runInTransaction } from "@/services/inventory/transaction";
import { formatRs } from "@/services/orders/format";
import { cancelOrderWithRefund } from "@/services/refunds/cancel";

export interface SlaRunResult {
  /** Past-due pending orders looked at in this run. */
  checked: number;
  cancelled: number;
  /** Prepaid orders that got a refund record. */
  refunds: number;
  /** Changed by someone else meanwhile (confirmed, already cancelled…). */
  skipped: number;
  failed: number;
  orderNumbers: string[];
}

export interface SlaRunOptions {
  now?: Date;
  /** Max orders per run (keeps one invocation well inside the function time limit). */
  limit?: number;
}

const hoursLabel = (hours: number) => (hours % 24 === 0 ? `${hours / 24 === 1 ? "24 hours" : `${hours / 24} days`}` : `${hours} hours`);

export async function autoCancelUnconfirmedOrders(options: SlaRunOptions = {}): Promise<SlaRunResult> {
  await connectDB();
  const now = options.now ?? new Date();
  const result: SlaRunResult = { checked: 0, cancelled: 0, refunds: 0, skipped: 0, failed: 0, orderNumbers: [] };

  const optedOut = await User.distinct("_id", { "settings.autoCancelUnconfirmed": false });
  const due = await Order.find(
    { status: "pending", confirmBy: { $ne: null, $lte: now }, ...(optedOut.length ? { sellerId: { $nin: optedOut } } : {}) },
    { _id: 1, sellerId: 1, orderNumber: 1 }
  )
    .sort({ confirmBy: 1 })
    .limit(options.limit ?? 200)
    .lean();
  if (!due.length) return result;

  const sellers = await User.find({ _id: { $in: [...new Set(due.map((o) => o.sellerId.toString()))].map((id) => new Types.ObjectId(id)) } }, { settings: 1 }).lean();
  const slaHours = new Map(sellers.map((s) => [s._id.toString(), s.settings?.confirmSlaHours ?? DEFAULT_CONFIRM_SLA_HOURS]));

  for (const o of due) {
    result.checked += 1;
    const hours = slaHours.get(o.sellerId.toString()) ?? DEFAULT_CONFIRM_SLA_HOURS;
    const reason = `Not confirmed within ${hoursLabel(hours)} — cancelled automatically`;
    try {
      const refund = await runInTransaction(async (session) => {
        const { order, refund } = await cancelOrderWithRefund(o.sellerId, o._id.toString(), SYSTEM_ACTOR, { reason, now, session });
        await Notification.create(
          [
            {
              sellerId: o.sellerId,
              type: "order_status",
              severity: "warning",
              title: `Order ${order.orderNumber} cancelled — not confirmed in ${hoursLabel(hours)}`,
              body: `Stock is back on the shelf.${refund ? ` A refund of ${formatRs(refund.amount)} is waiting for you to send.` : ""} You can change this in Settings → Orders.`,
              link: `/dashboard/orders/${order.id}`,
              data: { orderId: order.id, orderNumber: order.orderNumber, reason: "sla_expired", refundId: refund?.id ?? null },
              dedupeKey: `order:${order.id}:auto_cancelled`,
            },
          ],
          { session }
        );
        return refund;
      });
      result.cancelled += 1;
      if (refund) result.refunds += 1;
      result.orderNumbers.push(o.orderNumber);
    } catch (error) {
      if (isHttpError(error) && error.status === 409) {
        result.skipped += 1;
        continue;
      }
      result.failed += 1;
      console.error(`[cron:orders-sla] ${o._id.toString()} failed:`, error instanceof Error ? error.message : error);
    }
  }
  return result;
}
