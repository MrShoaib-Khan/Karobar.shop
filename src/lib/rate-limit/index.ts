import { Schema } from "mongoose";

import { connectDB } from "@/lib/db";
import { tooManyRequests } from "@/lib/api/errors";
import { defineModel } from "@/models/shared";

interface IRateLimitBucket {
  _id: string;
  count: number;
  expiresAt: Date;
}

const bucketSchema = new Schema<IRateLimitBucket>(
  {
    _id: { type: String, required: true },
    count: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, collection: "rate_limits" }
);
bucketSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RateLimitBucket = defineModel<IRateLimitBucket>("RateLimitBucket", bucketSchema);

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
  limit: number;
  count: number;
}

/**
 * Fixed-window rate limit stored in Mongo (`rate_limits`, TTL-cleaned).
 * Every call counts as one hit. Keys should be namespaced, e.g. `otp:+923001234567`.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
  await connectDB();
  const windowMs = windowSeconds * 1000;
  const windowStart = Math.floor(Date.now() / windowMs) * windowMs;
  const resetAt = new Date(windowStart + windowMs);

  const doc = await RateLimitBucket.findOneAndUpdate(
    { _id: `${key}|${windowStart}` },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: resetAt } },
    { upsert: true, returnDocument: "after" }
  ).lean();

  const count = doc?.count ?? 1;
  return { allowed: count <= limit, remaining: Math.max(0, limit - count), resetAt, limit, count };
}

/** Same as `rateLimit` but throws a 429 HttpError (with Retry-After) when over the limit. */
export async function enforceRateLimit(key: string, limit: number, windowSeconds: number, message?: string): Promise<RateLimitResult> {
  const result = await rateLimit(key, limit, windowSeconds);
  if (!result.allowed) throw tooManyRequests(message, (result.resetAt.getTime() - Date.now()) / 1000);
  return result;
}

/** Clears all windows of a key (e.g. after a successful OTP verification). */
export async function resetRateLimit(key: string): Promise<void> {
  await connectDB();
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  await RateLimitBucket.deleteMany({ _id: { $regex: `^${escaped}\\|` } });
}
