
"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

import { useMe } from "@/hooks/useMe";
import {
  ArrowRight,
  ArrowUpRight,
  ShoppingBag,
  ShoppingCart,
  TrendingUp,
  Package,
  Sparkles,
  Store,
} from "lucide-react";

const noopSubscribe = () => () => {};

export default function WelcomeBanner() {
  const { data } = useMe();
  // The name comes from a client query: render it only after hydration so server and client HTML match.
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const firstName = hydrated ? data?.user.fullName.split(" ")[0] : undefined;
  return (
    <section className="group relative isolate min-h-[185px] overflow-hidden rounded-[22px] border border-emerald-100 bg-gradient-to-r from-[#d9f8e9] via-[#e8fbf2] to-[#baf2d8] shadow-sm">

      {/* BACKGROUND DECORATIONS */}
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">

        <div className="absolute -right-10 -top-24 h-64 w-64 rounded-full bg-white/35 blur-2xl" />

        <div className="absolute right-[35%] top-[-60px] h-48 w-48 rounded-full border-[25px] border-white/20" />

        <div className="absolute bottom-[-100px] left-[40%] h-52 w-52 rounded-full bg-emerald-300/20 blur-3xl" />

        <div className="absolute right-0 top-0 h-full w-1/3 bg-gradient-to-l from-white/10 to-transparent" />

        {/* Floating circles */}
        <div className="absolute right-[43%] top-8 h-3 w-3 animate-pulse rounded-full bg-emerald-400/50" />
        <div className="absolute right-[28%] bottom-8 h-4 w-4 rounded-full bg-emerald-400/30" />
        <div className="absolute right-[15%] top-7 h-2 w-2 rounded-full bg-white" />
      </div>

      {/* LEFT CONTENT */}
      <div className="relative z-20 flex min-h-[185px] items-center px-6 py-7 sm:px-9">

        <div className="max-w-[590px]">

          {/* Greeting */}
          <div className="mb-3 flex items-center gap-3">
            <span className="text-4xl">👋</span>

            <span className="rounded-full border border-emerald-200/70 bg-white/50 px-3 py-1 text-[10px] font-bold uppercase tracking-[1.5px] text-emerald-800">
              Business Dashboard
            </span>
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[32px]">
            Welcome back{firstName ? `, ${firstName}` : ""}!
          </h1>

          <p className="mt-2 max-w-[440px] text-sm leading-relaxed text-slate-700 sm:text-[15px]">
            Your business is growing. Let&apos;s make it even bigger together!
            Keep managing, selling and growing.
          </p>

          {/* ACTIONS */}
          <div className="mt-5 flex flex-wrap items-center gap-3">

            <Link
              href="/dashboard/products"
              className="group/btn flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-700/20 transition duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-emerald-700/30"
            >
              <Store size={17} aria-hidden />
              Manage products
              <ArrowRight
                size={16}
                className="transition-transform group-hover/btn:translate-x-1"
              />
            </Link>

            <Link
              href="/dashboard/reports"
              className="flex items-center gap-2 rounded-xl border border-emerald-700/15 bg-white/50 px-4 py-3 text-sm font-semibold text-emerald-900 transition hover:bg-white/80"
            >
              See reports
              <ArrowUpRight size={16} aria-hidden />
            </Link>

          </div>
        </div>
      </div>

      {/* RIGHT ILLUSTRATION */}
      <div className="pointer-events-none absolute bottom-0 right-5 hidden h-full w-[48%] items-end justify-center md:flex lg:right-10">

        <div className="relative flex h-full w-full max-w-[540px] items-end justify-center">

          {/* Ground */}
          <div className="absolute bottom-2 left-[8%] right-[5%] h-2 rounded-full bg-emerald-700/20 blur-sm" />

          {/* Store */}
          <div className="relative z-10 mb-2 flex flex-col items-center transition duration-500 group-hover:-translate-y-1">

            {/* Store roof */}
            <div className="relative z-20 flex h-10 w-[175px] items-end overflow-hidden rounded-t-xl border-b-4 border-emerald-800 bg-emerald-700 shadow-lg">

              <div className="h-full flex-1 bg-emerald-500" />
              <div className="h-full flex-1 bg-white" />
              <div className="h-full flex-1 bg-emerald-500" />
              <div className="h-full flex-1 bg-white" />
              <div className="h-full flex-1 bg-emerald-500" />
              <div className="h-full flex-1 bg-white" />
              <div className="h-full flex-1 bg-emerald-500" />

            </div>

            {/* Store body */}
            <div className="relative flex h-[105px] w-[155px] items-end justify-center rounded-b-xl border-x-4 border-b-4 border-slate-200 bg-white shadow-xl">

              <div className="mb-0 flex h-[72px] w-[115px] items-center justify-center gap-3 rounded-t-lg border-4 border-sky-200 bg-gradient-to-br from-sky-100 to-blue-200">

                <div className="h-full w-1/2 border-r-4 border-white/80 bg-sky-300/50" />

                <div className="relative flex h-full w-1/2 items-end justify-center">
                  <div className="h-[55px] w-9 rounded-t-md border-2 border-white bg-gradient-to-b from-blue-500 to-sky-600" />
                </div>

              </div>

              {/* Store base */}
              <div className="absolute -bottom-1 left-[-12px] right-[-12px] h-2 rounded-full bg-emerald-600 shadow-md" />

            </div>
          </div>

          {/* Shopping packages */}
          <div className="absolute bottom-3 left-[7%] z-20 flex items-end gap-1">

            <div className="relative flex h-11 w-12 items-center justify-center rounded-md border-b-4 border-amber-700 bg-amber-500 shadow-md">
              <Package size={25} className="text-amber-100" />
            </div>

            <div className="relative flex h-14 w-14 items-center justify-center rounded-md border-b-4 border-orange-700 bg-orange-400 shadow-md">
              <ShoppingBag size={28} className="text-orange-100" />
            </div>

          </div>

          {/* Floating cart */}
          <div className="absolute bottom-8 right-[7%] z-20 flex h-[72px] w-[72px] rotate-[-7deg] items-center justify-center rounded-2xl border border-white/70 bg-white/80 text-emerald-600 shadow-xl backdrop-blur-md transition duration-500 group-hover:rotate-0">
            <ShoppingCart size={38} strokeWidth={2.3} />
          </div>

          {/* Growth chart */}
          <div className="absolute bottom-2 right-[-1%] flex h-[110px] items-end gap-2 opacity-70">

            <div className="h-9 w-7 rounded-t-lg bg-emerald-400/40" />
            <div className="h-14 w-7 rounded-t-lg bg-emerald-500/50" />
            <div className="h-20 w-7 rounded-t-lg bg-emerald-500/70" />
            <div className="h-28 w-7 rounded-t-lg bg-emerald-600/80" />

          </div>

          {/* Upward trend arrow */}
          <TrendingUp
            size={75}
            strokeWidth={2.5}
            className="absolute right-[1%] top-4 rotate-[-8deg] text-emerald-600 drop-shadow-sm"
          />

          {/* Floating sparkle */}
          <Sparkles
            size={23}
            className="absolute left-[30%] top-7 text-emerald-500"
          />

          <Sparkles
            size={17}
            className="absolute right-[30%] top-12 text-yellow-500"
          />

        </div>
      </div>

    </section>
  );
}
