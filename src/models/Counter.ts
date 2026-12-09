import { Schema, type ClientSession, type Types } from "mongoose";

import { ORDER_NUMBER_PREFIX, ORDER_NUMBER_START } from "@/constants/orders";

import { defineModel } from "./shared";

export interface ICounter {
  _id: Types.ObjectId;
  /** null for platform-wide counters (e.g. invoices). */
  sellerId: Types.ObjectId | null;
  name: string;
  seq: number;
}

const counterSchema = new Schema<ICounter>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    name: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { versionKey: false }
);

counterSchema.index({ sellerId: 1, name: 1 }, { unique: true });

const Counter = defineModel<ICounter>("Counter", counterSchema);

/**
 * Atomically increments and returns the next value of a counter.
 * The first call returns `start + 1` (default start 0 → 1).
 */
export async function nextSequence(
  sellerId: Types.ObjectId | string | null,
  name: string,
  options: { start?: number; session?: ClientSession } = {}
): Promise<number> {
  const start = options.start ?? 0;
  const doc = await Counter.findOneAndUpdate(
    { sellerId: sellerId ?? null, name },
    [{ $set: { seq: { $add: [{ $ifNull: ["$seq", start] }, 1] } } }],
    { upsert: true, returnDocument: "after", session: options.session, updatePipeline: true }
  ).lean();
  if (!doc) throw new Error(`Counter ${name} could not be incremented`);
  return doc.seq;
}

export function formatOrderNumber(seq: number): string {
  return `${ORDER_NUMBER_PREFIX}${seq}`;
}

/** Next per-seller order number: KRB-1001, KRB-1002, … */
export async function nextOrderNumber(sellerId: Types.ObjectId | string, session?: ClientSession): Promise<string> {
  return formatOrderNumber(await nextSequence(sellerId, "order", { start: ORDER_NUMBER_START, session }));
}

export { Counter };
export default Counter;
