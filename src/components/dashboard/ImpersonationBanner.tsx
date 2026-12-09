"use client";

import { Eye } from "lucide-react";

import { useMe, useStopImpersonation } from "@/hooks/useMe";

/** Shown while an admin is viewing a seller's account. */
export default function ImpersonationBanner() {
  const { data } = useMe();
  const stop = useStopImpersonation();
  if (!data?.impersonating) return null;

  return (
    <div role="status" className="sticky top-0 z-40 border-b border-amber-300 bg-amber-100 text-amber-950">
      <div className="mx-auto flex max-w-[1800px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm lg:px-6">
        <Eye size={16} className="shrink-0" aria-hidden />
        <p className="min-w-0 flex-1">
          Viewing as <strong className="font-bold">{data.user.businessName || data.user.fullName}</strong>
          <span className="hidden sm:inline"> — you are signed in as {data.impersonating.adminName}</span>
        </p>
        <button
          type="button"
          onClick={() => stop.mutate()}
          disabled={stop.isPending}
          className="inline-flex h-9 items-center rounded-lg bg-amber-900 px-3 text-xs font-bold text-white hover:bg-amber-950 disabled:opacity-60"
        >
          {stop.isPending ? "Returning…" : "Return to admin"}
        </button>
      </div>
    </div>
  );
}
