import Link from "next/link";
import { Bot, Check, MessageCircle, ShoppingBag, Truck } from "lucide-react";
import type { ReactNode } from "react";

import { Skeleton } from "@/components/ui/Skeleton";

export function AuthLogo({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className="inline-flex items-center gap-2.5" aria-label="Karobar.shop home">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 text-white shadow-sm">
        <ShoppingBag size={22} aria-hidden />
      </span>
      <span className={light ? "text-lg font-extrabold tracking-tight text-white" : "text-lg font-extrabold tracking-tight text-slate-900"}>
        Karobar<span className={light ? "text-emerald-300" : "text-emerald-600"}>.shop</span>
      </span>
    </Link>
  );
}

const POINTS = [
  { icon: MessageCircle, text: "WhatsApp & Instagram orders in one place" },
  { icon: Bot, text: "AI agent replies 24/7 in Urdu, English & Roman Urdu" },
  { icon: Truck, text: "Compare courier rates and track every COD parcel" },
];

/**
 * Auth page frame. Phones: logo, then the form right away (nothing above the fold but the form).
 * Desktop: a calm brand panel on the left, the form on the right.
 */
export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-dvh w-full bg-gradient-to-b from-emerald-50/70 via-surface to-surface">
      <div className="mx-auto grid min-h-dvh w-full max-w-6xl lg:grid-cols-2 lg:gap-10 lg:p-8">
        <aside className="relative hidden overflow-hidden rounded-3xl bg-sidebar p-10 text-white lg:flex lg:flex-col lg:justify-between">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-emerald-400/20 blur-3xl" aria-hidden />
          <div className="pointer-events-none absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-emerald-500/10 blur-3xl" aria-hidden />
          <AuthLogo light />
          <div className="relative">
            <p className="text-sm font-semibold uppercase tracking-wider text-emerald-300">Apna karobar, asaan</p>
            <h2 className="mt-3 text-4xl font-extrabold leading-tight tracking-tight">
              Sell on WhatsApp &amp; Instagram.
              <br />
              We handle the rest.
            </h2>
            <ul className="mt-8 space-y-4">
              {POINTS.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3 text-[15px] text-emerald-50">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-emerald-300">
                    <Icon size={18} aria-hidden />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>
          <div className="relative flex items-center gap-3 rounded-2xl bg-white/5 p-4 text-sm text-emerald-50 ring-1 ring-white/10">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
              <Check size={16} aria-hidden />
            </span>
            Made for small businesses across Pakistan — Lahore se Karachi tak.
          </div>
        </aside>

        <section className="flex w-full min-w-0 flex-col px-4 pb-8 pt-5 sm:px-6 lg:justify-center lg:py-0">
          <div className="mb-5 lg:hidden">
            <AuthLogo />
          </div>
          <div className="mx-auto w-full max-w-md">{children}</div>
        </section>
      </div>
    </main>
  );
}

/** White card that holds an auth form. */
export function AuthCard({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-card sm:p-7">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      <div className="mt-5">{children}</div>
    </div>
  );
}

/** Inline error/info box for form-level messages. */
export function FormMessage({ tone = "error", children }: { tone?: "error" | "info" | "success"; children: ReactNode }) {
  const styles = {
    error: "border-red-200 bg-red-50 text-red-700",
    info: "border-amber-200 bg-amber-50 text-amber-800",
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  }[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-xl border px-3.5 py-2.5 text-sm ${styles}`}>
      {children}
    </div>
  );
}

/** Suspense fallback for auth pages (they read `?next=` / `?invite=` on the client). */
export function AuthFallback() {
  return (
    <AuthShell>
      <div className="space-y-4 rounded-2xl border border-slate-200/70 bg-white p-5 shadow-card sm:p-7">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-64" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    </AuthShell>
  );
}
