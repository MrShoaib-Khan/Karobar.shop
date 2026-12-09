import mongoose from "mongoose";
import { NextRequest } from "next/server";

import { SESSION_COOKIE, createSessionToken, hashPassword, signSession } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import User, { type IUser, type UserDoc } from "@/models/User";

export const TEST_PASSWORD = "Password123";
export const BASE_URL = "http://localhost:3000";

let seq = 0;
function uniqueSuffix() {
  seq += 1;
  return `${Date.now() % 1_000_000}${seq}`.slice(-7).padStart(7, "0");
}

export interface TestUser {
  user: UserDoc;
  /** `auth_token=<jwt>` — pass to `makeRequest({ cookie })`. */
  cookie: string;
  token: string;
  password: string;
}

type UserOverrides = Partial<Omit<IUser, "password">> & { password?: string };

async function createUser(role: "seller" | "admin", overrides: UserOverrides = {}): Promise<TestUser> {
  await connectDB();
  const suffix = uniqueSuffix();
  const password = overrides.password ?? TEST_PASSWORD;
  const user = await User.create({
    fullName: role === "admin" ? "Test Admin" : "Test Seller",
    email: `${role}${suffix}@example.com`,
    phoneNumber: `+92300${suffix}`,
    businessName: role === "admin" ? "Karobar HQ" : `Test Store ${suffix}`,
    ...overrides,
    role,
    password: await hashPassword(password),
  });
  const token = await createSessionToken(user);
  return { user, token, cookie: `${SESSION_COOKIE}=${token}`, password };
}

/** Creates a seller (role "seller") and returns a ready-to-use session cookie. */
export function createTestSeller(overrides: UserOverrides = {}): Promise<TestUser> {
  return createUser("seller", overrides);
}

export function createTestAdmin(overrides: UserOverrides = {}): Promise<TestUser> {
  return createUser("admin", overrides);
}

/** Cookie for an admin impersonating a seller (without going through the route). */
export async function impersonationCookie(adminId: string, sellerId: string): Promise<string> {
  const token = await signSession({ userId: sellerId, role: "seller", impersonatorId: adminId });
  return `${SESSION_COOKIE}=${token}`;
}

export interface MakeRequestOptions {
  method?: string;
  /** JSON body (serialized automatically). */
  body?: unknown;
  /** Raw `Cookie` header, e.g. from `createTestSeller().cookie`. */
  cookie?: string;
  formData?: FormData;
  headers?: Record<string, string>;
  searchParams?: Record<string, string | number | boolean | undefined>;
}

/** Builds a `NextRequest` for calling route handlers directly. `url` may be a path ("/api/me"). */
export function makeRequest(url: string, options: MakeRequestOptions = {}): NextRequest {
  const full = new URL(url, BASE_URL);
  for (const [key, value] of Object.entries(options.searchParams ?? {})) {
    if (value !== undefined) full.searchParams.set(key, String(value));
  }
  const headers = new Headers(options.headers);
  if (options.cookie) headers.set("cookie", options.cookie);

  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    body = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
    if (!headers.has("content-type")) headers.set("content-type", "application/json");
  }

  const method = options.method ?? (body !== undefined ? "POST" : "GET");
  return new NextRequest(full, { method, headers, body });
}

export interface RouteResult<T = any> { // eslint-disable-line @typescript-eslint/no-explicit-any
  status: number;
  /** Parsed JSON body (or text when not JSON, null when empty). */
  body: T;
  headers: Headers;
  res: Response;
  /** `auth_token=<value>` from Set-Cookie, if the response set one ("" value = cleared). */
  sessionCookie: string | null;
}

type Handler = (req: NextRequest, ctx: { params: Promise<any> }) => Promise<Response> | Response; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Calls a route handler like Next would: `handler(req, { params: Promise })`. */
export async function callRoute<T = any>( // eslint-disable-line @typescript-eslint/no-explicit-any
  handler: Handler,
  req: NextRequest,
  params: Record<string, string | string[]> = {}
): Promise<RouteResult<T>> {
  const res = await handler(req, { params: Promise.resolve(params) });
  const text = await res.clone().text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return { status: res.status, body: body as T, headers: res.headers, res, sessionCookie: sessionCookieFrom(res) };
}

/** Extracts `auth_token=<value>` from a response's Set-Cookie headers. */
export function sessionCookieFrom(res: Response): string | null {
  for (const header of res.headers.getSetCookie()) {
    const [pair] = header.split(";");
    if (pair.startsWith(`${SESSION_COOKIE}=`)) return pair;
  }
  return null;
}

/** Deletes all documents in every collection of the current test database. */
export async function clearDatabase(): Promise<void> {
  const db = mongoose.connection.db;
  if (!db) return;
  const collections = await db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}
