/**
 * Session tokens (JWT, HS256 via `jose`). No database or `next/headers` imports here,
 * so this module is safe to use from `src/proxy.ts`.
 */
import { SignJWT, jwtVerify, errors as joseErrors } from "jose";

import type { UserRole } from "@/constants/users";

/** Name of the httpOnly session cookie. */
export const SESSION_COOKIE = "auth_token";
/** Normal session lifetime. */
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
/** Impersonation sessions expire sooner. */
export const IMPERSONATION_TTL_SECONDS = 60 * 60 * 2;

const DEV_FALLBACK_SECRET = "karobar-dev-only-jwt-secret-change-me-please-0123456789";
const ISSUER = "karobar.shop";

export interface Session {
  /** The effective account (the seller being acted as, when impersonating). */
  userId: string;
  role: UserRole;
  /** The real admin behind an impersonation session, otherwise null. */
  impersonatorId: string | null;
  expiresAt: Date;
}

let warned = false;
function getSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") throw new Error("JWT_SECRET is required in production");
    if (!warned && process.env.NODE_ENV !== "test") {
      console.warn("[auth] JWT_SECRET is not set; using an insecure development secret.");
      warned = true;
    }
    return new TextEncoder().encode(DEV_FALLBACK_SECRET);
  }
  return new TextEncoder().encode(secret);
}

function normalizeRole(role: unknown): UserRole | null {
  if (role === "admin") return "admin";
  if (role === "seller" || role === "user") return "seller"; // "user" = legacy name for seller
  return null;
}

export async function signSession(
  payload: { userId: string; role: UserRole; impersonatorId?: string | null },
  options: { ttlSeconds?: number } = {}
): Promise<string> {
  const ttl = options.ttlSeconds ?? (payload.impersonatorId ? IMPERSONATION_TTL_SECONDS : SESSION_TTL_SECONDS);
  const claims: Record<string, unknown> = { role: payload.role };
  if (payload.impersonatorId) claims.imp = payload.impersonatorId;
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.userId)
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + ttl)
    .sign(getSecret());
}

/** Verifies signature and expiry. Returns null for any invalid, expired or malformed token. */
export async function verifySession(token: string | null | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecret(), { issuer: ISSUER, algorithms: ["HS256"] });
    // Tokens issued before the issuer claim existed carry `userId` instead of `sub`.
    const userId = payload.sub ?? (typeof payload.userId === "string" ? payload.userId : undefined);
    const role = normalizeRole(payload.role);
    if (!userId || !role || !payload.exp) return null;
    return {
      userId,
      role,
      impersonatorId: typeof payload.imp === "string" ? payload.imp : null,
      expiresAt: new Date(payload.exp * 1000),
    };
  } catch (error) {
    if (!(error instanceof joseErrors.JOSEError)) throw error;
    return null;
  }
}

export interface CookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: "lax";
  path: string;
  maxAge: number;
}

export function sessionCookieOptions(maxAge = SESSION_TTL_SECONDS): CookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  };
}

/** Reads the session cookie value from a `Cookie` header-bearing request. */
export function readSessionToken(req: { cookies?: { get(name: string): { value: string } | undefined }; headers: Headers }): string | null {
  const fromJar = req.cookies?.get(SESSION_COOKIE)?.value;
  if (fromJar) return fromJar;
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return null;
}
