/** Customer SMS + seller notifications for returns, refunds and claims (best effort). */
import type { ClientSession } from "mongoose";

import { sendSms } from "@/lib/sms";
import type { NotificationType } from "@/constants/users";
import { Notification, type NotificationSeverity } from "@/models/Notification";
import type { IOrder } from "@/models/Order";
import { User } from "@/models/User";

import { oid, orderPhone, type Oid } from "./common";

/** Public base URL for links in SMS (same env vars as the channels module). */
export function appUrl(): string {
  const fromEnv = process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  return (fromEnv || "http://localhost:3000").replace(/\/+$/, "");
}

export function trackPath(order: Pick<IOrder, "publicToken">): string {
  return `/track/${order.publicToken}`;
}

/**
 * Sends an SMS to the order's phone. Never throws: a missing SMS gateway must not undo a refund
 * or an approval (the seller sees the status on screen and the customer on the tracking page).
 */
export async function smsCustomer(sellerId: Oid, order: Pick<IOrder, "customerSnapshot" | "orderNumber">, text: string): Promise<boolean> {
  const phone = orderPhone(order);
  if (!phone) return false;
  try {
    const seller = await User.findById(oid(sellerId), { businessName: 1 }).lean();
    const from = seller?.businessName?.trim();
    await sendSms(phone, from ? `${from}: ${text}` : text);
    return true;
  } catch (error) {
    if (process.env.NODE_ENV !== "test") console.warn(`[returns] SMS for ${order.orderNumber} not sent:`, error instanceof Error ? error.message : error);
    return false;
  }
}

export async function notifySeller(
  sellerId: Oid,
  input: { title: string; body?: string; link?: string; severity?: NotificationSeverity; data?: Record<string, unknown>; dedupeKey?: string; type?: NotificationType },
  session?: ClientSession | null
): Promise<void> {
  await Notification.create(
    [
      {
        sellerId: oid(sellerId),
        type: input.type ?? "return_requested",
        severity: input.severity ?? "warning",
        title: input.title.slice(0, 200),
        body: input.body?.slice(0, 2000),
        link: input.link ?? null,
        data: input.data ?? null,
        dedupeKey: input.dedupeKey ?? null,
      },
    ],
    { session: session ?? undefined }
  );
}
