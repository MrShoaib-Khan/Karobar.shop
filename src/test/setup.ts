import { randomUUID } from "node:crypto";

import mongoose from "mongoose";
import { afterAll, beforeAll, inject } from "vitest";

import { connectDB, disconnectDB } from "@/lib/db";

/** Each test file gets its own database on the shared in-memory replica set. */
export function databaseUri(base: string, dbName: string): string {
  const url = new URL(base);
  url.pathname = `/${dbName}`;
  return url.toString();
}

beforeAll(async () => {
  globalThis.mongooseCache = undefined;
  process.env.MONGODB_URI = databaseUri(inject("mongoUri"), `test_${randomUUID().replace(/-/g, "").slice(0, 12)}`);

  // Register every model, then build their indexes so unique constraints apply in tests.
  await import("@/models");
  await import("@/lib/rate-limit");
  await connectDB();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});

afterAll(async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
  }
  await disconnectDB();
});
