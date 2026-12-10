/**
 * Shared guard for `/api/cron/*` route handlers (PLAN D1).
 *
 * Vercel Cron calls each path with `GET` and `Authorization: Bearer $CRON_SECRET`; other
 * schedulers may `POST`. Without `CRON_SECRET` every cron route answers 503 so a forgotten
 * secret never leaves the jobs open to the internet.
 */
import type { NextRequest } from "next/server";

import { fail, ok, withApi } from "@/lib/api";
import { safeEqual } from "@/lib/crypto";

/** `null` when the request carries the cron secret, else the failure response to return. */
export function checkCronAuth(req: Pick<NextRequest, "headers">): Response | null {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return fail(503, "CRON_SECRET is not set", { code: "CRON_NOT_CONFIGURED" });
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return fail(401, "Unauthorized", { code: "UNAUTHORIZED" });
  return null;
}

/** `{ GET, POST }` handlers that check the secret, run the job and return its summary. */
export function cronHandlers(job: () => Promise<unknown>) {
  const handler = withApi(async (req: NextRequest) => {
    const denied = checkCronAuth(req);
    if (denied) return denied;
    return ok(await job(), { headers: { "Cache-Control": "no-store" } });
  });
  return { GET: handler, POST: handler };
}
