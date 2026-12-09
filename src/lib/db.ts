import mongoose from "mongoose";

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  var mongooseCache: MongooseCache | undefined;
}

function getCache(): MongooseCache {
  if (!globalThis.mongooseCache) {
    globalThis.mongooseCache = { conn: null, promise: null };
  }
  return globalThis.mongooseCache;
}

/**
 * Connects to MongoDB once per process and reuses the connection.
 * Reads MONGODB_URI lazily so importing this module never throws (e.g. during `next build`).
 */
const connectDB = async (): Promise<typeof mongoose> => {
  const cached = getCache();

  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (!cached.promise) {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
      throw new Error("MONGODB_URI is not set. Add it to .env.local (or run `npm run dev:memory`).");
    }
    cached.promise = mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  }

  try {
    cached.conn = await cached.promise;
  } catch (error) {
    cached.promise = null;
    throw error;
  }

  return cached.conn;
};

/** Closes the cached connection (tests and scripts). */
export async function disconnectDB(): Promise<void> {
  const cached = getCache();
  cached.conn = null;
  cached.promise = null;
  await mongoose.disconnect();
}

export { connectDB };
export default connectDB;
