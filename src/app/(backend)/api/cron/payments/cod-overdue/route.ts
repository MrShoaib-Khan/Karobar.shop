import { cronHandlers } from "@/services/cron/auth";
import { notifyOverdueCod } from "@/services/cron/cod-overdue";

/**
 * GET|POST /api/cron/payments/cod-overdue — tells sellers about COD still with the courier after
 * its payout cycle (`cod_expected` past `dueAt`). Each ledger entry is alerted once.
 * Auth: `Authorization: Bearer $CRON_SECRET` (Vercel Cron sends it). Idempotent.
 */
export const { GET, POST } = cronHandlers(() => notifyOverdueCod());
