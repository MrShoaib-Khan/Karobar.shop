"use client";

import { ArrowRight, Rocket, X } from "lucide-react";
import { useSyncExternalStore } from "react";

import { ButtonLink } from "@/components/ui";
import { ONBOARDING_STEPS } from "@/constants/users";
import { useMe } from "@/hooks/useMe";

const KEY = "karobar:onboarding-banner-dismissed";
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const readDismissed = () => window.localStorage.getItem(KEY) === "1";

/**
 * "Finish setting up your shop" card on the dashboard home for sellers who haven't completed
 * onboarding. Dismissible (remembered on this device) — we don't force-redirect busy sellers.
 */
export default function OnboardingBanner() {
  const { data } = useMe();
  // Hidden during SSR (server snapshot = dismissed) to avoid a flash, then read from localStorage.
  const dismissed = useSyncExternalStore(subscribe, readDismissed, () => true);
  const user = data?.user;
  if (!user || user.role !== "seller" || user.onboarding?.completed || dismissed) return null;

  const stepIndex = Math.max(0, ONBOARDING_STEPS.indexOf(user.onboarding?.step ?? "business"));
  const dismiss = () => {
    window.localStorage.setItem(KEY, "1");
    listeners.forEach((fn) => fn());
  };

  return (
    <section className="relative flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-white p-4 pr-12 shadow-card sm:flex-row sm:items-center sm:gap-4 sm:p-5 sm:pr-14">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600" aria-hidden>
        <Rocket size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-bold text-slate-900">Finish setting up your shop</p>
        <p className="mt-0.5 text-sm text-slate-500">
          {stepIndex} of 4 steps done. Bas thora sa kaam baqi hai — it takes 2 minutes.
        </p>
        <div className="mt-2 h-1.5 w-full max-w-xs rounded-full bg-slate-100">
          <div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${(stepIndex / 4) * 100}%` }} />
        </div>
      </div>
      <ButtonLink href="/dashboard/onboarding" icon={<ArrowRight size={16} aria-hidden />} className="flex-row-reverse sm:shrink-0">
        Continue setup
      </ButtonLink>
      <button type="button" onClick={dismiss} aria-label="Hide this reminder" className="absolute right-1.5 top-1.5 flex h-11 w-11 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600">
        <X size={18} />
      </button>
    </section>
  );
}
