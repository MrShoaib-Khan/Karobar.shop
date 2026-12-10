/**
 * Seller notifications (Phase 4A).
 *
 * - `notify(sellerId, { type, title, body, link, priority, dedupeKey })` stores an in-app
 *   notification (a repeated `dedupeKey` is a no-op) and emails it right away when the seller's
 *   preferences say so. Inside a transaction (`session`) the email waits for the outbox cron.
 * - Older producers write `Notification` documents directly; the email outbox
 *   (`flushEmailOutbox`, cron) picks those up too, and `toNotificationDTO` renders them all.
 * - Preferences: in-app always; email on/off per group (defaults in ./types); daily digest.
 */
import { Types, type ClientSession } from "mongoose";

import { notFound } from "@/lib/api/errors";
import { connectDB } from "@/lib/db";
import { isValidEmail, sendEmail } from "@/lib/email";
import { digestEmail, notificationEmail, type DigestLine } from "@/lib/email/templates";
import { Notification, type INotification } from "@/models/Notification";
import { User, type IUser } from "@/models/User";
import { appUrl } from "@/services/returns/notify";
import { formatRs } from "@/services/orders/format";
import {
  markAllReadSchema,
  notificationListQuerySchema,
  notificationPrefsSchema,
  notifyInputSchema,
  type NotificationListQuery,
  type NotificationPrefsInput,
  type NotifyInput,
} from "@/validators/notifications";

import { priorityOf, toNotificationDTO } from "./serialize";
import { GROUP_INFO, NOTIFICATION_GROUPS, defaultEmailPrefs, groupOf, type NotificationDTO, type NotificationListDTO, type NotificationPrefsDTO } from "./types";

export * from "./types";
export { toNotificationDTO, safeLink, fallbackLink } from "./serialize";

type Oid = Types.ObjectId | string;
const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);

const SEVERITY_FOR_PRIORITY = { low: "info", normal: "info", high: "warning" } as const;

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: number }).code === 11000;
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export interface NotifyResult {
  id: string | null;
  /** False when a notification with the same dedupe key already existed. */
  created: boolean;
  emailed: boolean;
}

export async function notify(sellerId: Oid, input: NotifyInput, options: { session?: ClientSession | null; now?: Date } = {}): Promise<NotifyResult> {
  await connectDB();
  const data = notifyInputSchema.parse(input);
  const seller = oid(sellerId);
  const doc = {
    sellerId: seller,
    type: data.type,
    severity: data.severity ?? SEVERITY_FOR_PRIORITY[data.priority ?? "normal"],
    priority: data.priority ?? null,
    title: data.title,
    body: data.body,
    link: data.link ?? null,
    data: data.data ?? null,
    dedupeKey: data.dedupeKey ?? null,
    ...(options.now ? { createdAt: options.now, updatedAt: options.now } : {}),
  };

  let id: string | null = null;
  let created = false;
  try {
    if (data.dedupeKey) {
      const res = await Notification.updateOne({ sellerId: seller, dedupeKey: data.dedupeKey }, { $setOnInsert: doc }, { upsert: true, session: options.session ?? undefined, timestamps: !options.now });
      created = res.upsertedCount === 1;
      id = res.upsertedId ? res.upsertedId.toString() : null;
    } else {
      const [n] = await Notification.create([doc], { session: options.session ?? undefined, timestamps: !options.now });
      created = true;
      id = n._id.toString();
    }
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }

  let emailed = false;
  if (created && id && !options.session) emailed = (await dispatchEmail(id)) === "sent";
  return { id, created, emailed };
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

export async function unreadCount(sellerId: Oid): Promise<number> {
  await connectDB();
  return Notification.countDocuments({ sellerId: oid(sellerId), readAt: null });
}

export async function listNotifications(sellerId: Oid, query: NotificationListQuery = {}): Promise<NotificationListDTO> {
  await connectDB();
  const q = notificationListQuerySchema.parse(query);
  const seller = oid(sellerId);
  const filter: Record<string, unknown> = { sellerId: seller };
  if (q.filter === "unread") filter.readAt = null;
  if (q.group) filter.type = { $in: GROUP_INFO[q.group].types };
  const [rows, total, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean<INotification[]>(),
    Notification.countDocuments(filter),
    unreadCount(seller),
  ]);
  return { items: rows.map(toNotificationDTO), total, page: q.page, limit: q.limit, unread };
}

export async function markRead(sellerId: Oid, id: string, read = true): Promise<{ notification: NotificationDTO; unread: number }> {
  await connectDB();
  if (!Types.ObjectId.isValid(id)) throw notFound("Notification not found");
  const n = await Notification.findOneAndUpdate({ _id: new Types.ObjectId(id), sellerId: oid(sellerId) }, { $set: { readAt: read ? new Date() : null } }, { returnDocument: "after" }).lean<INotification>();
  if (!n) throw notFound("Notification not found");
  return { notification: toNotificationDTO(n), unread: await unreadCount(sellerId) };
}

export async function markAllRead(sellerId: Oid, input: { group?: string } = {}): Promise<{ updated: number; unread: number }> {
  await connectDB();
  const { group } = markAllReadSchema.parse(input);
  const filter: Record<string, unknown> = { sellerId: oid(sellerId), readAt: null };
  if (group) filter.type = { $in: GROUP_INFO[group].types };
  const res = await Notification.updateMany(filter, { $set: { readAt: new Date() } });
  return { updated: res.modifiedCount, unread: await unreadCount(sellerId) };
}

// ---------------------------------------------------------------------------
// Preferences
// ---------------------------------------------------------------------------

type PrefsUser = Pick<IUser, "_id" | "email" | "businessName" | "isActive" | "notificationPrefs">;

function prefsOf(user: Pick<IUser, "email" | "notificationPrefs"> | null): NotificationPrefsDTO {
  const stored = user?.notificationPrefs?.email ?? {};
  const email = defaultEmailPrefs();
  for (const g of NOTIFICATION_GROUPS) if (typeof stored[g] === "boolean") email[g] = stored[g];
  return { email, dailyDigest: Boolean(user?.notificationPrefs?.dailyDigest), emailAddress: isValidEmail(user?.email) ? user!.email! : null };
}

export async function getPreferences(sellerId: Oid): Promise<NotificationPrefsDTO> {
  await connectDB();
  const user = await User.findById(oid(sellerId), { email: 1, notificationPrefs: 1 }).lean<PrefsUser>();
  if (!user) throw notFound("Account not found");
  return prefsOf(user);
}

export async function updatePreferences(sellerId: Oid, input: NotificationPrefsInput): Promise<NotificationPrefsDTO> {
  await connectDB();
  const patch = notificationPrefsSchema.parse(input);
  const current = await getPreferences(sellerId);
  const $set: Record<string, unknown> = { "notificationPrefs.email": { ...current.email, ...(patch.email ?? {}) } };
  if (patch.dailyDigest !== undefined) $set["notificationPrefs.dailyDigest"] = patch.dailyDigest;
  await User.updateOne({ _id: oid(sellerId) }, { $set });
  return getPreferences(sellerId);
}

// ---------------------------------------------------------------------------
// Email: instant alerts (outbox) and the daily digest
// ---------------------------------------------------------------------------

export type EmailOutcome = "sent" | "skipped" | "failed" | "already_handled";

/**
 * Emails one notification if the seller wants emails for its group. Claims it first
 * (`emailStatus: null → "sending"`), so concurrent calls and the cron never send twice.
 */
export async function dispatchEmail(notificationId: string, cache = new Map<string, PrefsUser | null>()): Promise<EmailOutcome> {
  const n = await Notification.findOneAndUpdate({ _id: new Types.ObjectId(notificationId), emailStatus: null }, { $set: { emailStatus: "sending" } }, { returnDocument: "after" }).lean<INotification>();
  if (!n) return "already_handled";

  const key = n.sellerId.toString();
  if (!cache.has(key)) cache.set(key, await User.findById(n.sellerId, { email: 1, businessName: 1, isActive: 1, notificationPrefs: 1 }).lean<PrefsUser>());
  const user = cache.get(key) ?? null;
  const prefs = prefsOf(user);
  const finish = (status: "sent" | "skipped" | "failed") => Notification.updateOne({ _id: n._id }, { $set: { emailStatus: status, ...(status === "sent" ? { emailedAt: new Date() } : {}) } });

  if (!user?.isActive || !prefs.emailAddress || !prefs.email[groupOf(n.type)] || n.readAt) {
    await finish("skipped");
    return "skipped";
  }
  const dto = toNotificationDTO(n);
  try {
    const mail = notificationEmail({ appUrl: appUrl(), businessName: user.businessName ?? "", title: dto.title, body: dto.body, link: dto.link, linkLabel: dto.linkLabel });
    await sendEmail({ to: prefs.emailAddress, ...mail, tags: [{ name: "type", value: dto.type }] });
    await finish("sent");
    return "sent";
  } catch (error) {
    if (process.env.NODE_ENV !== "test") console.warn(`[notifications] email for ${notificationId} failed:`, error instanceof Error ? error.message : error);
    await finish("failed");
    return "failed";
  }
}

/** Sends pending alert emails for notifications from the last `maxAgeHours` (cron, every few minutes). */
export async function flushEmailOutbox(options: { now?: Date; limit?: number; maxAgeHours?: number } = {}) {
  await connectDB();
  const now = options.now ?? new Date();
  const since = new Date(now.getTime() - (options.maxAgeHours ?? 24) * 3600_000);
  const pending = await Notification.find({ emailStatus: null, createdAt: { $gte: since, $lte: now } }, { _id: 1 })
    .sort({ createdAt: 1 })
    .limit(options.limit ?? 200)
    .lean();
  const cache = new Map<string, PrefsUser | null>();
  const result = { checked: pending.length, sent: 0, skipped: 0, failed: 0 };
  for (const p of pending) {
    const outcome = await dispatchEmail(p._id.toString(), cache);
    if (outcome === "sent") result.sent += 1;
    else if (outcome === "failed") result.failed += 1;
    else result.skipped += 1;
  }
  return result;
}

const pkDayOf = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });

/**
 * Daily digest for sellers who turned it on: yesterday's numbers, what needs attention and the
 * unread notifications of the last 24 hours. One per seller per PK day (claimed atomically).
 */
export async function sendDailyDigests(options: { now?: Date; limit?: number } = {}) {
  await connectDB();
  const now = options.now ?? new Date();
  const today = pkDayOf(now);
  const yesterday = pkDayOf(new Date(now.getTime() - 24 * 3600_000));
  const sellers = await User.find(
    { role: { $ne: "admin" as const }, isActive: true, email: { $type: "string" }, "notificationPrefs.dailyDigest": true, "notificationPrefs.lastDigestOn": { $ne: today } },
    { email: 1, businessName: 1, isActive: 1, notificationPrefs: 1 }
  )
    .limit(options.limit ?? 500)
    .lean<PrefsUser[]>();

  // Lazy import: analytics pulls in the reports/ledger modules, only needed here.
  const { getAttention, getSalesReport } = await import("@/services/analytics");
  const result = { checked: sellers.length, sent: 0, skipped: 0, failed: 0 };
  for (const seller of sellers) {
    const claimed = await User.updateOne({ _id: seller._id, "notificationPrefs.lastDigestOn": { $ne: today } }, { $set: { "notificationPrefs.lastDigestOn": today } });
    if (claimed.modifiedCount === 0 || !isValidEmail(seller.email)) {
      result.skipped += 1;
      continue;
    }
    try {
      const [sales, attention, recent] = await Promise.all([
        getSalesReport(seller._id, { range: "custom", from: yesterday, to: yesterday }, now),
        getAttention(seller._id, now),
        Notification.find({ sellerId: seller._id, readAt: null, createdAt: { $gte: new Date(now.getTime() - 24 * 3600_000) } }).sort({ createdAt: -1 }).limit(8).lean<INotification[]>(),
      ]);
      const t = sales.totals;
      if (!t.orders.value && !t.deliveredSales.value && !attention.length && !recent.length) {
        result.skipped += 1;
        continue;
      }
      const summary =
        t.orders.value || t.deliveredSales.value
          ? `Yesterday: ${t.orders.value} order${t.orders.value === 1 ? "" : "s"} worth ${formatRs(t.ordersValue.value)}, ${formatRs(t.deliveredSales.value)} delivered.`
          : "No new orders yesterday.";
      const attentionLines: DigestLine[] = attention.map((a) => ({ title: a.kind === "cod_overdue" && a.amount ? `${formatRs(a.amount)} COD overdue from couriers` : a.title, detail: a.hint, link: a.href }));
      const updates: DigestLine[] = recent.map(toNotificationDTO).map((d) => ({ title: d.title, detail: d.body, link: d.link }));
      const mail = digestEmail({ appUrl: appUrl(), businessName: seller.businessName ?? "", dayLabel: new Date(`${today}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }), summary, attention: attentionLines, updates });
      await sendEmail({ to: seller.email!, ...mail, tags: [{ name: "type", value: "digest" }] });
      result.sent += 1;
    } catch (error) {
      if (process.env.NODE_ENV !== "test") console.warn(`[notifications] digest for ${seller._id.toString()} failed:`, error instanceof Error ? error.message : error);
      result.failed += 1;
    }
  }
  return result;
}

export { priorityOf };
