/**
 * Walks every route file under src/app/(backend)/api/ and checks the guards:
 *  - every handler of a route that calls `requireSeller` answers 401 without a session cookie;
 *  - every `[id]` route answers 404 when another seller passes ids they don't own, and the owner's
 *    data is unchanged afterwards;
 *  - a plain seller gets 403 from every admin route.
 * A new route file is picked up automatically. A new `[param]` route needs a valid body in a
 * `src/test/route-guards/<module>.guard.ts` file (see registry.ts) — no shared list to edit.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { callRoute, createTestSeller, makeRequest } from "@/test/helpers";
import { CHANNEL_TOKEN_PLAINTEXT } from "@/test/route-guards/channels.guard";
import { METHODS, type GuardFixture, type GuardModule, type Method } from "@/test/route-guards/registry";

const GUARD_MODULES: GuardModule[] = Object.values(
  import.meta.glob<{ default: GuardModule }>("../route-guards/*.guard.ts", { eager: true }),
).map((m) => m.default);
const BODIES = Object.assign({}, ...GUARD_MODULES.map((m) => m.bodies)) as GuardModule["bodies"];
const NOT_ID_ROUTES = Object.assign({}, ...GUARD_MODULES.map((m) => m.notIdRoutes ?? {})) as Record<string, string>;

/** Creates every module's owner data; fixtures keyed by route prefix. */
async function setupAll(sellerId: Parameters<GuardModule["setup"]>[0]): Promise<Record<string, GuardFixture>> {
  const all: Record<string, GuardFixture> = {};
  for (const m of GUARD_MODULES) Object.assign(all, await m.setup(sellerId));
  return all;
}

const API_DIR = path.resolve(__dirname, "../../app/(backend)/api");

interface RouteFile {
  /** e.g. "products/[id]/images" */
  route: string;
  file: string;
  source: string;
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return walk(full);
    return e.name === "route.ts" ? [full] : [];
  });
}

const ROUTES: RouteFile[] = walk(API_DIR)
  .map((file) => ({ file, route: path.relative(API_DIR, path.dirname(file)).split(path.sep).join("/"), source: readFileSync(file, "utf8") }))
  .sort((a, b) => a.route.localeCompare(b.route));

const sellerRoutes = ROUTES.filter((r) => /\brequireSeller\(/.test(r.source));
const adminRoutes = ROUTES.filter((r) => /\brequireAdmin\(/.test(r.source));

type Handler = Parameters<typeof callRoute>[0];
async function handlers(r: RouteFile): Promise<[Method, Handler][]> {
  const mod = (await import(/* @vite-ignore */ r.file)) as Partial<Record<Method, Handler>>;
  return METHODS.filter((m) => typeof mod[m] === "function").map((m) => [m, mod[m]!]);
}

/** URL path and params for a route, with placeholder ids. */
function urlFor(route: string, ids: Record<string, string>) {
  const params: Record<string, string> = {};
  const url =
    "/api/" +
    route.replace(/\[(\w+)\]/g, (_, name: string) => {
      params[name] = ids[name] ?? ids.id;
      return params[name];
    });
  return { url, params };
}

describe("route guards", () => {
  it("found the seller routes", () => {
    expect(sellerRoutes.length).toBeGreaterThan(25);
    expect(sellerRoutes.map((r) => r.route)).toContain("orders/[id]/status");
  });

  it("every requireSeller route answers 401 without a cookie", async () => {
    const failures: string[] = [];
    const fakeId = "64b000000000000000000001";
    for (const r of sellerRoutes) {
      for (const [method, handler] of await handlers(r)) {
        const { url, params } = urlFor(r.route, { id: fakeId, imageId: fakeId });
        const res = await callRoute(handler, makeRequest(url, { method, ...(method === "GET" || method === "DELETE" ? {} : { body: {} }) }), params);
        if (res.status !== 401) failures.push(`${method} ${url} → ${res.status}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("every requireSeller route answers 401 for a forged or expired cookie", async () => {
    const failures: string[] = [];
    const forged = "auth_token=eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOiI2NGIwMDAwMDAwMDAwMDAwMDAwMDAwMDEiLCJyb2xlIjoic2VsbGVyIn0.bad";
    for (const r of sellerRoutes.filter((x) => !x.route.includes("["))) {
      for (const [method, handler] of await handlers(r)) {
        const res = await callRoute(handler, makeRequest(`/api/${r.route}`, { method, cookie: forged }));
        if (res.status !== 401) failures.push(`${method} /api/${r.route} → ${res.status}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("another seller's ids → 404 on every [id] route, and nothing changes", async () => {
    const owner = await createTestSeller();
    const intruder = await createTestSeller();
    const fixtures = await setupAll(owner.user._id);

    const failures: string[] = [];
    const missing: string[] = [];
    for (const r of sellerRoutes.filter((x) => x.route.includes("[") && !(x.route in NOT_ID_ROUTES))) {
      for (const [method, handler] of await handlers(r)) {
        const make = BODIES[r.route]?.[method as Method];
        const fixture = fixtures[r.route.split("/")[0]];
        if (!make || !fixture) {
          missing.push(`${method} ${r.route}`);
          continue;
        }
        const { url, params } = urlFor(r.route, fixture.params);
        const res = await callRoute(handler, makeRequest(url, { method, cookie: intruder.cookie, ...make() }), params);
        if (res.status !== 404) failures.push(`${method} ${url} → ${res.status} ${JSON.stringify(res.body).slice(0, 120)}`);
      }
    }
    expect(missing, "add these [param] routes to a src/test/route-guards/<module>.guard.ts file").toEqual([]);
    expect(failures).toEqual([]);
    for (const f of Object.values(fixtures)) await f.verifyUnchanged?.();
  });

  it("no GET response leaks _id, passwords, hashes, encrypted fields or a channel access token", async () => {
    const owner = await createTestSeller();
    const fixtures = await setupAll(owner.user._id);
    const BAD = /^(_id|__v|password|.*[hH]ash|encrypted.*|.*Encrypted|iv|authTag|publicToken)$/;
    const leaks = (v: unknown, at: string, out: string[]) => {
      if (Array.isArray(v)) v.forEach((x, i) => leaks(x, `${at}[${i}]`, out));
      else if (v && typeof v === "object")
        for (const [k, x] of Object.entries(v)) {
          if (BAD.test(k)) out.push(`${at}.${k}`);
          leaks(x, `${at}.${k}`, out);
        }
      return out;
    };

    const found: string[] = [];
    const tokenChecked: string[] = [];
    let checked = 0;
    for (const r of [...sellerRoutes, ROUTES.find((x) => x.route === "me")!]) {
      const mod = (await import(/* @vite-ignore */ r.file)) as { GET?: Handler };
      if (!mod.GET || r.route.includes("[imageId]")) continue;
      const fixture = fixtures[r.route.split("/")[0]];
      // Non-id routes (e.g. channels/[type]) are checked when their module gives params for them.
      if (r.route in NOT_ID_ROUTES && !fixture) continue;
      const { url, params } = urlFor(r.route, fixture?.params ?? { id: "" });
      const res = await callRoute(mod.GET, makeRequest(url, { cookie: owner.cookie }), params);
      if (res.status !== 200) continue;
      checked++;
      tokenChecked.push(url);
      if (JSON.stringify(res.body).includes(CHANNEL_TOKEN_PLAINTEXT)) found.push(`${url}: channel access token`);
      if (typeof res.body === "string") {
        if (/\b(_id|password|phoneHash|publicToken)\b/.test(res.body.split("\n")[0])) found.push(`${url}: CSV header`);
      } else leaks(res.body, url, found);
    }
    expect(checked).toBeGreaterThan(15);
    expect(tokenChecked).toEqual(expect.arrayContaining(["/api/channels", "/api/channels/whatsapp"]));
    expect(found).toEqual([]);
  });

  it("a seller gets 403 from every admin route", async () => {
    const seller = await createTestSeller();
    const failures: string[] = [];
    for (const r of adminRoutes) {
      for (const [method, handler] of await handlers(r)) {
        const body = method === "GET" || method === "DELETE" ? {} : { body: { sellerId: seller.user._id.toString() } };
        const res = await callRoute(handler, makeRequest(`/api/${r.route}`, { method, cookie: seller.cookie, ...body }));
        if (res.status !== 403) failures.push(`${method} /api/${r.route} → ${res.status}`);
      }
    }
    expect(adminRoutes.length).toBeGreaterThan(0);
    expect(failures).toEqual([]);
  });
});
