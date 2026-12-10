import { z } from "zod";

import { RANGE_KEYS } from "@/services/analytics/range";
import { REPORTS } from "@/services/analytics/reports";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-01");

export const rangeQuerySchema = z.object({
  range: z.enum(RANGE_KEYS).default("30d"),
  from: day.optional(),
  to: day.optional(),
});

export const homeQuerySchema = z.object({ range: z.enum(["today", "7d", "30d"]).default("7d") });

export const reportQuerySchema = rangeQuerySchema.extend({ report: z.enum(REPORTS, { message: "Unknown report" }) });
export type ReportQuery = z.infer<typeof reportQuerySchema>;
