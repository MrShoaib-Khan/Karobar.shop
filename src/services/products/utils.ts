import { randomBytes } from "node:crypto";

import type { Types } from "mongoose";

import { HttpError } from "@/lib/api";
import type { Actor } from "@/lib/audit";

/** Who is acting and for which seller (from `requireSeller`). */
export interface SellerCtx {
  sellerId: Types.ObjectId;
  actor: Actor;
}

/** "Lawn Suit (3-pc)" → "lawn-suit-3-pc". Empty for names without Latin letters/digits. */
export function slugify(value: string, max = 80): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
}

export function randomToken(length = 5): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(length);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

/** "Lawn Suit" → "LAW"; falls back to "PRD". */
export function skuPrefix(name: string): string {
  const letters = slugify(name).replace(/[^a-z]/g, "").slice(0, 3).toUpperCase();
  return letters.length >= 2 ? letters : "PRD";
}

/** 409 with a field error (shown under the field in forms). */
export function fieldConflict(field: string, message: string, code = "DUPLICATE"): HttpError {
  return new HttpError(409, message, { code, errors: { [field]: [message] } });
}

/** 400 with a field error. */
export function fieldInvalid(field: string, message: string, code = "VALIDATION_ERROR"): HttpError {
  return new HttpError(400, message, { code, errors: { [field]: [message] } });
}

/** Cells starting with = + - @ are prefixed with ' so spreadsheet apps don't run them as formulas. */
export function csvSafe(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** Reverses `csvSafe` on import. */
export function csvUnsafe(value: string): string {
  return /^'[=+\-@]/.test(value) ? value.slice(1) : value;
}
