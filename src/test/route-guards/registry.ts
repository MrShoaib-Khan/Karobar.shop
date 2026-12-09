/**
 * Route-guard registry. Each module adds a `<module>.guard.ts` file here describing how
 * to create one seller's data for its `[param]` routes and a valid body per method, so
 * `src/test/api/route-guards.test.ts` can prove another seller gets 404 (and that a 404
 * can't hide behind a 400). Adding a file is enough; no shared list to edit.
 */
import type { Types } from "mongoose";

export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type Method = (typeof METHODS)[number];

export type RequestParts = { body?: unknown; formData?: FormData };

export interface GuardFixture {
  /** Values for dynamic segments, by param name (e.g. `id`, `imageId`). */
  params: Record<string, string>;
  /** Runs after the intruder's requests: assert the owner's data is unchanged. */
  verifyUnchanged?: () => Promise<void>;
}

export interface GuardModule {
  /** First path segment(s) under /api this module owns, e.g. ["products", "categories"]. */
  prefixes: string[];
  /** Creates the owner's data; one fixture per prefix. */
  setup: (ownerSellerId: Types.ObjectId) => Promise<Record<string, GuardFixture>>;
  /** A valid request for each `[param]` route + method. */
  bodies: Record<string, Partial<Record<Method, () => RequestParts>>>;
  /** Dynamic routes whose segment is not a seller-owned id (e.g. `channels/[type]`), with the reason. */
  notIdRoutes?: Record<string, string>;
}

export function defineGuards(mod: GuardModule): GuardModule {
  return mod;
}

export function pngForm(field = "file") {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const form = new FormData();
  form.append(field, new File([png], "x.png", { type: "image/png" }));
  return form;
}
