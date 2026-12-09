#!/usr/bin/env node
/**
 * Starts an in-memory MongoDB replica set for local development and prints its URI.
 * Data is lost when the process stops. Usage: npm run db:memory  (Ctrl+C to stop)
 *
 *   --seed     also create demo accounts (see scripts/lib/seed.mjs)
 *   --port N   fixed port (default 27117)
 */
import { MongoMemoryReplSet } from "mongodb-memory-server";

import { seedDemoAccounts } from "./lib/seed.mjs";

const args = process.argv.slice(2);
const portArg = args.indexOf("--port");
const port = portArg >= 0 ? Number(args[portArg + 1]) : 27117;

const replSet = await MongoMemoryReplSet.create({
  replSet: { count: 1, storageEngine: "wiredTiger" },
  instanceOpts: [{ port }],
});
const uri = replSet.getUri("karobar");

if (args.includes("--seed")) await seedDemoAccounts(uri);

console.log(`MONGODB_URI=${uri}`);
console.log("In-memory MongoDB is running. Press Ctrl+C to stop.");

const stop = async () => {
  await replSet.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
