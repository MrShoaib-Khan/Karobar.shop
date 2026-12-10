/**
 * The monthly billing job (`POST /api/cron/billing/monthly`). Safe to run every day:
 *  - starts scheduled plan changes that are due;
 *  - adds this month's copy of monthly charges;
 *  - on the 1st (Pakistan time), or when a month is given, issues last month's invoices
 *    (sellers already billed are skipped, so re-runs never double-bill);
 *  - marks unpaid invoices past their due date overdue; expires old invite links.
 */
import { connectDB } from "@/lib/db";
import Invite from "@/models/Invite";

import { generateRecurringCharges } from "./charges";
import { issueMonth, markOverdueInvoices } from "./invoices";
import { pkDayOfMonth, previousPeriodKey } from "./period";
import { activateDuePlans } from "./plans";

export async function runMonthlyBilling(options: { now?: Date; periodKey?: string } = {}) {
  await connectDB();
  const now = options.now ?? new Date();
  const plansActivated = await activateDuePlans(now);
  const recurring = await generateRecurringCharges(now);
  const shouldIssue = Boolean(options.periodKey) || pkDayOfMonth(now) === 1;
  const invoices = shouldIssue ? await issueMonth(options.periodKey ?? previousPeriodKey(now), { now }) : null;
  const overdue = await markOverdueInvoices(now);
  const expired = await Invite.updateMany({ status: "pending", expiresAt: { $lte: now } }, { $set: { status: "expired" } });
  return { plansActivated, recurringCharges: recurring.created, invoices, overdueMarked: overdue, invitesExpired: expired.modifiedCount };
}
