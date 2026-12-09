import mongoose, { type ClientSession } from "mongoose";

import { connectDB } from "@/lib/db";

/**
 * Runs `fn` inside a transaction. When the caller passes its own `session` (already in a
 * transaction) `fn` simply joins it; otherwise a new transaction is started and retried by the
 * driver on transient errors (write conflicts between concurrent orders).
 */
export async function runInTransaction<T>(fn: (session: ClientSession) => Promise<T>, session?: ClientSession | null): Promise<T> {
  if (session) return fn(session);
  await connectDB();
  return mongoose.connection.transaction(fn);
}
