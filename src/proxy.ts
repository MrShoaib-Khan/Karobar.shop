import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE, verifySession } from "@/lib/auth/session";

const AUTH_PAGES = ["/auth/login", "/auth/register"];

function startsWithSegment(pathname: string, base: string) {
  return pathname === base || pathname.startsWith(`${base}/`);
}

function redirectTo(request: NextRequest, pathname: string, opts: { next?: boolean; clearCookie?: boolean } = {}) {
  const url = new URL(pathname, request.url);
  if (opts.next) url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  const res = NextResponse.redirect(url);
  if (opts.clearCookie) res.cookies.delete(SESSION_COOKIE);
  return res;
}

/**
 * Route protection. Verifies the session JWT (signature + expiry) — never trusts mere presence.
 * - /dashboard/**: sellers (incl. an admin impersonating a seller); plain admins go to /admin
 * - /admin/**: the real actor must be an admin
 * - /auth/login, /auth/register: logged-in users go to their home
 * API routes do their own checks (requireSeller / requireAdmin).
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const session = await verifySession(token);
  const hadInvalidToken = Boolean(token) && !session;

  const isDashboard = startsWithSegment(pathname, "/dashboard");
  const isAdmin = startsWithSegment(pathname, "/admin");
  const isAuthPage = AUTH_PAGES.some((p) => startsWithSegment(pathname, p));

  const realIsAdmin = session !== null && (session.role === "admin" || session.impersonatorId !== null);
  const home = session && session.role === "admin" ? "/admin" : "/dashboard";

  if (isAuthPage) {
    if (session) return redirectTo(request, home);
    if (hadInvalidToken) {
      const res = NextResponse.next();
      res.cookies.delete(SESSION_COOKIE);
      return res;
    }
    return NextResponse.next();
  }

  if (isDashboard || isAdmin) {
    if (!session) return redirectTo(request, "/auth/login", { next: true, clearCookie: hadInvalidToken });
    if (isAdmin && !realIsAdmin) return redirectTo(request, "/dashboard");
    if (isDashboard && session.role === "admin") return redirectTo(request, "/admin");
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/auth/login", "/auth/register", "/dashboard", "/dashboard/:path*", "/admin", "/admin/:path*"],
};
