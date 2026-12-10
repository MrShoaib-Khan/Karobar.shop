#!/usr/bin/env node
/**
 * Like scripts/dev-memory.mjs (in-memory MongoDB + demo accounts + next dev with dev login), but
 * starts next from the binary path given as the first argument. restart-dev.sh passes a symlink
 * so the process list doesn't show "next dev". Usage: node dev-memory-quiet.mjs <nextBin> [-p 3110]
 * NEXT_MODE=start serves the last `next build` instead (no HMR reloads; log in with a real password).
 */
import { spawn } from "node:child_process";

import { MongoMemoryReplSet } from "mongodb-memory-server";

import { seedDemoAccounts } from "../lib/seed.mjs";

const [nextBin, ...args] = process.argv.slice(2);
const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
const uri = replSet.getUri("karobar");
await seedDemoAccounts(uri);
console.log(`MONGODB_URI=${uri}`);

const mode = process.env.NEXT_MODE === "start" ? "start" : "dev";
const env = {
  ...process.env,
  MONGODB_URI: uri,
  ENABLE_DEV_LOGIN: "1",
  // Production refuses to send OTPs without a provider; the console one logs the code.
  SMS_PROVIDER: process.env.SMS_PROVIDER || "console",
  // Same for email: print instead of failing with NOT_CONFIGURED.
  EMAIL_PROVIDER: process.env.EMAIL_PROVIDER || "console",
  // Throw-away key for the in-memory data (production refuses to run without one).
  DATA_ENCRYPTION_KEY: process.env.DATA_ENCRYPTION_KEY || "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
};

// Other sessions on this machine sometimes stop every `next-server` process. When next goes away
// without us asking, start it again on the same database so a long test run can carry on.
let stopping = false;
let child;
function startNext() {
  child = spawn(process.execPath, [nextBin, mode, ...args], { stdio: "inherit", env });
  child.on("exit", (code, signal) => {
    console.log(`next exited code=${code} signal=${signal}`);
    if (stopping) return;
    console.log("restarting next…");
    setTimeout(startNext, 500);
  });
}
startNext();

const stop = async (code = 0) => {
  stopping = true;
  child.kill("SIGTERM");
  await replSet.stop();
  process.exit(code);
};
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
