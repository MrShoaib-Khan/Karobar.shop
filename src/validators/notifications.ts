import { z } from "zod";

import { NOTIFICATION_TYPES } from "@/constants/users";
import { NOTIFICATION_GROUPS } from "@/services/notifications/types";

export const notificationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  filter: z.enum(["all", "unread"]).default("all"),
  group: z.enum(NOTIFICATION_GROUPS).optional(),
});
export type NotificationListQuery = z.input<typeof notificationListQuerySchema>;

export const notificationReadSchema = z.object({ read: z.boolean().default(true) });

export const markAllReadSchema = z.object({ group: z.enum(NOTIFICATION_GROUPS).optional() }).default({});

export const notificationPrefsSchema = z
  .object({
    email: z.object(Object.fromEntries(NOTIFICATION_GROUPS.map((g) => [g, z.boolean()])) as Record<(typeof NOTIFICATION_GROUPS)[number], z.ZodBoolean>).partial().optional(),
    dailyDigest: z.boolean().optional(),
  })
  .strict();
export type NotificationPrefsInput = z.infer<typeof notificationPrefsSchema>;

/** Input of `notify()` (server-side producers). */
export const notifyInputSchema = z.object({
  type: z.enum(NOTIFICATION_TYPES),
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().max(2000).optional(),
  link: z.string().trim().max(500).optional().nullable(),
  priority: z.enum(["low", "normal", "high"]).optional(),
  severity: z.enum(["info", "success", "warning", "error"]).optional(),
  data: z.record(z.string(), z.unknown()).optional().nullable(),
  dedupeKey: z.string().trim().min(1).max(200).optional().nullable(),
});
export type NotifyInput = z.input<typeof notifyInputSchema>;
