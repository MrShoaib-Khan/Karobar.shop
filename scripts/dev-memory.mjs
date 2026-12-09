#!/usr/bin/env node
/**
 * `npm run dev:memory` — starts an in-memory MongoDB (seeded with demo accounts) and runs
 * `next dev` against it. Never touches the database in .env.local. Extra args go to `next dev`.
 * Enables the dev-only /api/dev/login route used by scripts/screenshot.mjs.
 */
import { spawn } from "node:child_process";

import { MongoMemoryReplSet } from "mongodb-memory-server";

import { seedDemoAccounts } from "./lib/seed.mjs";

const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
const uri = replSet.getUri("karobar");
await seedDemoAccounts(uri);
console.log(`MONGODB_URI=${uri}`);

const child = spawn("npx", ["next", "dev", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, MONGODB_URI: uri, ENABLE_DEV_LOGIN: "1" },
});

const stop = async (code = 0) => {
  child.kill("SIGTERM");
  await replSet.stop();
  process.exit(code);
};
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
child.on("exit", (code) => stop(code ?? 0));
