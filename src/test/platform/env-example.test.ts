/**
 * `.env.example` must list every environment variable the app reads, so a deploy never misses one.
 * Recognised reads: `process.env.X`, `env.X` (functions taking `env = process.env`), `env("X")`
 * (the payments config helper) and `process.env[\`PREFIX_${…}\`]` (documented as `PREFIX_<…>`).
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../../..");
const SRC = path.join(ROOT, "src");
/** Set by Node / Next / the platform, not by us. */
const PROVIDED = new Set(["NODE_ENV", "NEXT_RUNTIME", "VERCEL", "VERCEL_ENV", "VERCEL_URL", "CI"]);

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "test" && dir === SRC ? [] : walk(full);
    return /\.(ts|tsx|mts|mjs)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [full] : [];
  });
}

function usedVariables() {
  const names = new Map<string, string>();
  const prefixes = new Map<string, string>();
  for (const file of walk(SRC)) {
    const src = readFileSync(file, "utf8");
    const rel = path.relative(ROOT, file);
    for (const m of src.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) names.set(m[1], rel);
    for (const m of src.matchAll(/\benv\.([A-Z][A-Z0-9_]{2,})\b/g)) names.set(m[1], rel);
    for (const m of src.matchAll(/\benv\(\s*["'`]([A-Z][A-Z0-9_]*)["'`]\s*\)/g)) names.set(m[1], rel);
    for (const m of src.matchAll(/process\.env\[\s*`([A-Z][A-Z0-9_]*)\$\{/g)) prefixes.set(m[1], rel);
  }
  for (const n of PROVIDED) names.delete(n);
  return { names, prefixes };
}

function documented() {
  const text = readFileSync(path.join(ROOT, ".env.example"), "utf8");
  const vars = new Set<string>();
  for (const m of text.matchAll(/^#?\s*([A-Z][A-Z0-9_]*)=/gm)) vars.add(m[1]);
  return { vars, text };
}

describe(".env.example", () => {
  const { names, prefixes } = usedVariables();
  const { vars, text } = documented();

  it("finds the variables the app reads", () => {
    expect(names.size).toBeGreaterThan(30);
    for (const known of ["MONGODB_URI", "JWT_SECRET", "DATA_ENCRYPTION_KEY", "CRON_SECRET", "META_APP_SECRET", "POSTEX_API_TOKEN", "JAZZCASH_MERCHANT_ID"]) expect(names.has(known), known).toBe(true);
  });

  it("lists every variable used in src/", () => {
    const missing = [...names.entries()].filter(([n]) => !vars.has(n)).map(([n, file]) => `${n} (${file})`);
    expect(missing, `Add these to .env.example: ${missing.join(", ")}`).toEqual([]);
  });

  it("documents every dynamic prefix", () => {
    for (const [prefix, file] of prefixes) expect(text.includes(prefix), `${prefix}<…> from ${file}`).toBe(true);
  });

  it("has no real-looking secrets", () => {
    for (const m of text.matchAll(/^([A-Z][A-Z0-9_]*)=(.+)$/gm)) expect(m[2].trim(), m[1]).toBe("");
  });
});
