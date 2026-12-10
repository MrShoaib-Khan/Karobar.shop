import { Schema, type HydratedDocument, type Types } from "mongoose";

import { NOTIFICATION_TYPES, type NotificationType } from "@/constants/users";

import { defineModel, type Timestamps } from "./shared";

export const NOTIFICATION_SEVERITIES = ["info", "success", "warning", "error"] as const;
export type NotificationSeverity = (typeof NOTIFICATION_SEVERITIES)[number];

export const NOTIFICATION_PRIORITIES = ["low", "normal", "high"] as const;
export type NotificationPriority = (typeof NOTIFICATION_PRIORITIES)[number];

/** Email outbox state (services/notifications): null = not handled yet. */
export const NOTIFICATION_EMAIL_STATUSES = ["sending", "sent", "skipped", "failed"] as const;
export type NotificationEmailStatus = (typeof NOTIFICATION_EMAIL_STATUSES)[number];

export interface INotification extends Timestamps {
  _id: Types.ObjectId;
  /** Recipient seller (or admin) user id. */
  sellerId: Types.ObjectId;
  type: NotificationType;
  severity: NotificationSeverity;
  title: string;
  body?: string;
  /** In-app link, e.g. /dashboard/orders/<id>. */
  link?: string | null;
  data?: Record<string, unknown> | null;
  /** Prevents duplicate notifications for the same event. */
  dedupeKey?: string | null;
  readAt?: Date | null;
  emailedAt?: Date | null;
  /** Set by `notify()`; older producers leave it null and the type decides (see services/notifications). */
  priority?: NotificationPriority | null;
  emailStatus?: NotificationEmailStatus | null;
}

export type NotificationDoc = HydratedDocument<INotification>;

const notificationSchema = new Schema<INotification>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    severity: { type: String, enum: NOTIFICATION_SEVERITIES, default: "info" },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    body: { type: String, trim: true, maxlength: 2000 },
    link: { type: String, default: null },
    data: { type: Schema.Types.Mixed, default: null },
    dedupeKey: { type: String, default: null },
    readAt: { type: Date, default: null },
    emailedAt: { type: Date, default: null },
    priority: { type: String, enum: [...NOTIFICATION_PRIORITIES, null], default: null },
    emailStatus: { type: String, enum: [...NOTIFICATION_EMAIL_STATUSES, null], default: null },
  },
  { timestamps: true, versionKey: false }
);

notificationSchema.index({ sellerId: 1, createdAt: -1 });
notificationSchema.index({ sellerId: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ emailStatus: 1, createdAt: -1 }); // email outbox cron
notificationSchema.index({ sellerId: 1, dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } });

const Notification = defineModel<INotification>("Notification", notificationSchema);
export { Notification };
export default Notification;
