import mongoose from "mongoose";
import { unstable_rethrow } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type z } from "zod";

import { HttpError, badRequest, notFound, type FieldErrors } from "./errors";

export * from "./errors";

export interface ApiSuccess<T> {
  success: true;
  data: T;
  message?: string;
}

export interface ApiFailure {
  success: false;
  message: string;
  code?: string;
  errors?: FieldErrors;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

type InitArg = number | (ResponseInit & { message?: string });

/** `{ success: true, data }` with status 200 (or the given status / init). */
export function ok<T>(data: T, init: InitArg = 200): NextResponse<ApiSuccess<T>> {
  const { message, ...rest } = typeof init === "number" ? { status: init } : init;
  const body: ApiSuccess<T> = message ? { success: true, data, message } : { success: true, data };
  return NextResponse.json(body, rest);
}

/** `{ success: false, message, code?, errors? }`. */
export function fail(
  status: number,
  message: string,
  extra: { code?: string; errors?: FieldErrors; headers?: Record<string, string> } = {}
): NextResponse<ApiFailure> {
  const body: ApiFailure = { success: false, message };
  if (extra.code) body.code = extra.code;
  if (extra.errors) body.errors = extra.errors;
  return NextResponse.json(body, { status, headers: extra.headers });
}

/** Converts zod issues into `{ "items.0.quantity": ["..."] }`. Root-level issues go under `_root`. */
export function zodFieldErrors(error: ZodError): FieldErrors {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.map(String).join(".") : "_root";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

function isDuplicateKeyError(error: unknown): error is { code: number; keyValue?: Record<string, unknown>; keyPattern?: Record<string, unknown> } {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: unknown }).code === 11000;
}

/** Maps any thrown value to an API failure response. Never leaks internals on 500. */
export function errorToResponse(error: unknown): NextResponse<ApiFailure> {
  if (error instanceof HttpError) {
    return fail(error.status, error.message, { code: error.code, errors: error.errors, headers: error.headers });
  }
  if (error instanceof ZodError) {
    return fail(400, "Please check the highlighted fields", { code: "VALIDATION_ERROR", errors: zodFieldErrors(error) });
  }
  if (error instanceof mongoose.Error.ValidationError) {
    const errors: Record<string, string[]> = {};
    for (const [path, err] of Object.entries(error.errors)) errors[path] = [err.message];
    return fail(400, "Please check the highlighted fields", { code: "VALIDATION_ERROR", errors });
  }
  if (error instanceof mongoose.Error.CastError) {
    return fail(400, `Invalid value for ${error.path}`, { code: "INVALID_VALUE" });
  }
  if (isDuplicateKeyError(error)) {
    const fields = Object.keys(error.keyValue ?? error.keyPattern ?? {}).filter((f) => f !== "sellerId");
    const label = fields.length ? fields.join(", ") : "value";
    return fail(409, `This ${label} is already in use`, {
      code: "DUPLICATE",
      errors: Object.fromEntries(fields.map((f) => [f, ["Already in use"]])),
    });
  }
  console.error("[api] unhandled error:", error);
  return fail(500, "Something went wrong. Please try again.", { code: "INTERNAL_ERROR" });
}

export interface RouteCtx<P = Record<string, string | string[]>> {
  params: Promise<P>;
}

/**
 * Wraps a route handler: catches HttpError / zod / mongoose / duplicate-key errors and
 * returns the standard failure shape.
 *
 *   export const GET = withApi(async (req, { params }) => { ...; return ok(data); });
 */
export function withApi<P = Record<string, string | string[]>>(
  handler: (req: NextRequest, ctx: RouteCtx<P>) => Promise<Response> | Response
): (req: NextRequest, ctx: RouteCtx<P>) => Promise<Response> {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (error) {
      // Let Next.js handle its own control-flow errors (dynamic bail-out, redirect(), notFound()).
      unstable_rethrow(error);
      return errorToResponse(error);
    }
  };
}

/** Reads and validates a JSON body. Invalid JSON → 400; schema errors → 400 with field errors. */
export async function parseBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.output<S>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw badRequest("Request body must be valid JSON", undefined, "INVALID_JSON");
  }
  return schema.parse(body);
}

/** Validates query parameters (`?a=1&b=2`) against a schema. Repeated keys become arrays. */
export function parseQuery<S extends z.ZodType>(searchParams: URLSearchParams, schema: S): z.output<S> {
  const obj: Record<string, string | string[]> = {};
  for (const key of new Set(searchParams.keys())) {
    const all = searchParams.getAll(key);
    obj[key] = all.length > 1 ? all : all[0];
  }
  return schema.parse(obj);
}

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export interface Pagination {
  page: number;
  limit: number;
  skip: number;
  search?: string;
}

/** `page` (≥1, default 1), `limit` (1–100, default 20), `search` (trimmed, optional). */
export function parsePagination(
  searchParams: URLSearchParams,
  defaults: { limit?: number; maxLimit?: number } = {}
): Pagination {
  const maxLimit = defaults.maxLimit ?? MAX_PAGE_SIZE;
  const toInt = (value: string | null, fallback: number) => {
    const n = Number.parseInt(value ?? "", 10);
    return Number.isFinite(n) ? n : fallback;
  };
  const page = Math.max(1, toInt(searchParams.get("page"), 1));
  const limit = Math.min(maxLimit, Math.max(1, toInt(searchParams.get("limit"), defaults.limit ?? DEFAULT_PAGE_SIZE)));
  const search = searchParams.get("search")?.trim() || undefined;
  return { page, limit, skip: (page - 1) * limit, search };
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export function paginated<T>(items: T[], total: number, { page, limit }: { page: number; limit: number }): Paginated<T> {
  return { items, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

/** Escapes user input for use inside a RegExp (search boxes). */
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Parses a route id into an ObjectId; invalid ids are treated as not found. */
export function toObjectId(id: string | undefined | null, what = "Item"): mongoose.Types.ObjectId {
  if (!id || !mongoose.isValidObjectId(id) || !/^[0-9a-fA-F]{24}$/.test(id)) {
    throw notFound(`${what} not found`);
  }
  return new mongoose.Types.ObjectId(id);
}
