/**
 * Server-side auth: sessions, role guards, impersonation.
 * Route handlers should pass their `req` (works in tests and at runtime);
 * Server Components may call `getSession()` with no argument (reads `cookies()`).
 */
import bcrypt from "bcryptjs";
import { Types } from "mongoose";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";

import { connectDB } from "@/lib/db";
import { HttpError, badRequest, forbidden, notFound, unauthorized } from "@/lib/api/errors";
import type { Actor } from "@/lib/audit";
import User, { type IUser } from "@/models/User";
import { logAdminAction } from "@/models/AdminAuditLog";

import {
  IMPERSONATION_TTL_SECONDS,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  readSessionToken,
  sessionCookieOptions,
  signSession,
  verifySession,
  type Session,
} from "./session";

export * from "./session";

type RequestLike = { headers: Headers; cookies?: { get(name: string): { value: string } | undefined } };

// ---------------------------------------------------------------------------
// Passwords
// ---------------------------------------------------------------------------

const BCRYPT_ROUNDS = process.env.NODE_ENV === "test" ? 4 : 12;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export function verifyPassword(password: string, hash: string | undefined | null): Promise<boolean> {
  if (!hash) return Promise.resolve(false);
  return bcrypt.compare(password, hash);
}

// ---------------------------------------------------------------------------
// Cookies
// ---------------------------------------------------------------------------

export function setSessionCookie(res: NextResponse, token: string, maxAge = SESSION_TTL_SECONDS): NextResponse {
  res.cookies.set({ name: SESSION_COOKIE, value: token, ...sessionCookieOptions(maxAge) });
  return res;
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set({ name: SESSION_COOKIE, value: "", ...sessionCookieOptions(0) });
  return res;
}

/** Signs a normal (non-impersonation) session for a user. */
export function createSessionToken(user: Pick<IUser, "_id" | "role">): Promise<string> {
  return signSession({ userId: user._id.toString(), role: user.role === "admin" ? "admin" : "seller" });
}

// ---------------------------------------------------------------------------
// Sessions & guards
// ---------------------------------------------------------------------------

/** Verified session from the request cookie (or from `cookies()` when no request is given). */
export async function getSession(req?: RequestLike): Promise<Session | null> {
  const token = req ? readSessionToken(req) : (await cookies()).get(SESSION_COOKIE)?.value;
  return verifySession(token);
}

export interface SellerContext {
  /** Effective seller id — filter every seller-scoped query by this. */
  sellerId: Types.ObjectId;
  userId: string;
  session: Session;
  /** Who is really acting: the seller, or the admin impersonating them. Use for audit logs. */
  actor: Actor;
  impersonatorId: string | null;
  user: Pick<IUser, "_id" | "fullName" | "businessName" | "role" | "isActive">;
}

export interface AdminContext {
  adminId: Types.ObjectId;
  session: Session;
  actor: Actor;
  /** True when the admin is currently impersonating a seller. */
  impersonating: boolean;
  admin: Pick<IUser, "_id" | "fullName" | "email" | "role">;
}

const isSellerRole = (role: string) => role === "seller" || role === "user";

async function loadUser(id: string) {
  if (!Types.ObjectId.isValid(id)) return null;
  await connectDB();
  return User.findById(id)
    .select("fullName businessName email role isActive suspendedAt")
    .lean<Pick<IUser, "_id" | "fullName" | "businessName" | "email" | "role" | "isActive" | "suspendedAt">>();
}

/** Shown when an admin has suspended the account (login and every seller API). */
export const SUSPENDED_MESSAGE = "This account is suspended. Please contact Karobar.shop support to restore access.";
const suspendedError = () => new HttpError(401, SUSPENDED_MESSAGE, { code: "ACCOUNT_SUSPENDED" });

/** 401 without a valid session; 403 for non-sellers (an admin must impersonate first). */
export async function requireSeller(req?: RequestLike): Promise<SellerContext> {
  const session = await getSession(req);
  if (!session) throw unauthorized();

  const user = await loadUser(session.userId);
  if (user && !user.isActive && user.suspendedAt) throw suspendedError();
  if (!user || !user.isActive) throw unauthorized("Your session has ended. Please log in again.");
  if (!isSellerRole(user.role)) throw forbidden("This area is for seller accounts");

  let actor: Actor = { type: "seller", id: user._id.toString(), name: user.fullName };
  if (session.impersonatorId) {
    const admin = await loadUser(session.impersonatorId);
    if (!admin || !admin.isActive || admin.role !== "admin") throw unauthorized("Your session has ended. Please log in again.");
    actor = { type: "admin", id: admin._id.toString(), name: admin.fullName };
  }

  return {
    sellerId: user._id,
    userId: user._id.toString(),
    session,
    actor,
    impersonatorId: session.impersonatorId,
    user,
  };
}

/** Checks the *real* actor: an impersonating admin still passes; a seller never does. */
export async function requireAdmin(req?: RequestLike): Promise<AdminContext> {
  const session = await getSession(req);
  if (!session) throw unauthorized();

  const realId = session.impersonatorId ?? session.userId;
  const admin = await loadUser(realId);
  if (!admin || !admin.isActive) throw unauthorized("Your session has ended. Please log in again.");
  if (admin.role !== "admin") throw forbidden("Admins only");

  return {
    adminId: admin._id,
    session,
    actor: { type: "admin", id: admin._id.toString(), name: admin.fullName },
    impersonating: Boolean(session.impersonatorId),
    admin,
  };
}

// ---------------------------------------------------------------------------
// Impersonation
// ---------------------------------------------------------------------------

export interface IssuedSession {
  token: string;
  maxAge: number;
}

/**
 * Issues a 2h session acting as `sellerId`, remembering `adminId` as the real actor.
 * 404 if the seller doesn't exist; 403 if the target is an admin.
 */
export async function startImpersonation(
  adminId: Types.ObjectId | string,
  sellerId: string,
  options: { ip?: string | null } = {}
): Promise<IssuedSession & { seller: { id: string; fullName: string; businessName: string } }> {
  const seller = await loadUser(sellerId);
  if (!seller) throw notFound("Seller not found");
  if (seller.role === "admin") throw forbidden("Admins can't be impersonated");
  if (!seller.isActive) {
    throw new HttpError(409, seller.suspendedAt ? "This seller is suspended. Reactivate the account to switch in." : "This seller account is deactivated", { code: "SELLER_INACTIVE" });
  }

  const token = await signSession(
    { userId: seller._id.toString(), role: "seller", impersonatorId: adminId.toString() },
    { ttlSeconds: IMPERSONATION_TTL_SECONDS }
  );
  await logAdminAction({ adminId, action: "impersonation.start", targetSellerId: seller._id, ip: options.ip ?? null });
  return {
    token,
    maxAge: IMPERSONATION_TTL_SECONDS,
    seller: { id: seller._id.toString(), fullName: seller.fullName, businessName: seller.businessName },
  };
}

/** Ends impersonation and issues the admin's own session again (no re-login). */
export async function stopImpersonation(req?: RequestLike, options: { ip?: string | null } = {}): Promise<IssuedSession & { adminId: string }> {
  const session = await getSession(req);
  if (!session) throw unauthorized();
  if (!session.impersonatorId) throw badRequest("You are not viewing a seller account", undefined, "NOT_IMPERSONATING");

  const admin = await loadUser(session.impersonatorId);
  if (!admin || !admin.isActive || admin.role !== "admin") throw unauthorized("Your session has ended. Please log in again.");

  const token = await signSession({ userId: admin._id.toString(), role: "admin" });
  await logAdminAction({ adminId: admin._id, action: "impersonation.stop", targetSellerId: session.userId, ip: options.ip ?? null });
  return { token, maxAge: SESSION_TTL_SECONDS, adminId: admin._id.toString() };
}

/** Best-effort client IP for logs and rate limits. */
export function clientIp(req: { headers: Headers }): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}
