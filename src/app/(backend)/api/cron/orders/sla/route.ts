import { cronHandlers } from "@/services/cron/auth";
import { autoCancelUnconfirmedOrders } from "@/services/cron/orders-sla";

/**
 * GET|POST /api/cron/orders/sla — cancels orders still `pending` after their `confirmBy` time
 * (seller SLA, default 24h): restock, refund record when prepaid, seller notification.
 * Auth: `Authorization: Bearer $CRON_SECRET` (Vercel Cron sends it). Idempotent.
 */
export const { GET, POST } = cronHandlers(() => autoCancelUnconfirmedOrders());
