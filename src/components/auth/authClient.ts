import { apiPost, isApiError } from "@/lib/fetcher";

export type OtpPurposeInput = "login" | "signup" | "verify_phone";

export interface OtpIssued {
  phone: string;
  purpose: OtpPurposeInput;
  expiresAt: string;
  expiresInSeconds: number;
  /** Only outside production. */
  devCode?: string;
}

export interface AuthResult {
  user: { id: string; role: string; onboarding?: { completed: boolean } | null };
  redirectTo: string;
}

export function requestCode(phone: string, purpose: OtpPurposeInput) {
  return apiPost<OtpIssued>("/api/auth/otp/request", { phone, purpose });
}

/** Only same-site app paths (no `//evil.com`, no auth pages). */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  if (next.startsWith("/auth")) return null;
  return next;
}

/** Onboarding first when unfinished; otherwise `?next=` when it belongs to the user's area. */
export function destinationAfterAuth(redirectTo: string, next: string | null | undefined): string {
  const target = safeNext(next);
  if (redirectTo === "/dashboard/onboarding" || !target) return redirectTo;
  const area = redirectTo.startsWith("/admin") ? "/admin" : "/dashboard";
  return target === area || target.startsWith(`${area}/`) ? target : redirectTo;
}

/** First message for a field from an API error, if any. */
export function fieldError(error: unknown, field: string): string | undefined {
  return isApiError(error) ? error.fieldError(field) : undefined;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}
