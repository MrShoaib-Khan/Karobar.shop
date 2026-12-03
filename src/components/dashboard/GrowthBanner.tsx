
"use client";

import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Rocket,
  Sparkles,
  TrendingUp,
  Zap,
} from "lucide-react";

interface GrowthBannerProps {
  onExplore?: () => void;
}

export default function GrowthBanner({
  onExplore,
}: GrowthBannerProps) {
  return (
    <section className="relative isolate overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-950 via-emerald-800 to-teal-700 p-5 text-white shadow-lg shadow-emerald-900/10 sm:p-7 lg:p-8">
      {/* Background decorations */}
      <div className="pointer-events-none absolute -right-20 -top-28 -z-10 h-72 w-72 rounded-full border border-white/10" />
      <div className="pointer-events-none absolute -right-10 -top-16 -z-10 h-52 w-52 rounded-full border border-white/10" />
      <div className="pointer-events-none absolute -bottom-32 left-1/3 -z-10 h-64 w-64 rounded-full bg-emerald-400/10 blur-3xl" />

      <div className="grid items-center gap-8 lg:grid-cols-[1.3fr_0.7fr]">
        {/* Left content */}
        <div className="relative z-10">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-100 backdrop-blur-sm">
            <Sparkles size={13} className="text-amber-300" />
            GROW YOUR BUSINESS WITH KAROBAR
          </div>

          <h2 className="max-w-xl text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl lg:text-4xl">
            Ready to take your
            <span className="block text-emerald-300">
              business to the next level?
            </span>
          </h2>

          <p className="mt-3 max-w-lg text-sm leading-6 text-emerald-100/80">
            Discover smarter ways to increase sales, attract more customers,
            and build a successful online business with powerful insights.
          </p>

          {/* Benefits */}
          <div className="mt-5 flex flex-wrap gap-x-5 gap-y-3">
            {[
              "Grow your sales",
              "Reach more customers",
              "Smart business insights",
            ].map((item) => (
              <div
                key={item}
                className="flex items-center gap-2 text-xs font-medium text-emerald-50"
              >
                <CheckCircle2 size={15} className="text-emerald-300" />
                {item}
              </div>
            ))}
          </div>

          {/* CTA */}
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <button
              onClick={onExplore}
              className="group flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-xs font-bold text-emerald-800 shadow-lg shadow-black/10 transition hover:-translate-y-0.5 hover:bg-emerald-50"
            >
              Explore Growth Tools
              <ArrowRight
                size={15}
                className="transition group-hover:translate-x-1"
              />
            </button>

            <span className="text-xs font-medium text-emerald-100/70">
              Your next milestone starts here.
            </span>
          </div>
        </div>

        {/* Right illustration */}
        <div className="relative mx-auto hidden h-64 w-full max-w-sm items-center justify-center lg:flex">
          {/* Glow */}
          <div className="absolute h-48 w-48 rounded-full bg-emerald-300/20 blur-3xl" />

          {/* Main analytics card */}
          <div className="relative z-10 w-64 rotate-[-3deg] rounded-2xl border border-white/20 bg-white/10 p-4 shadow-2xl shadow-black/20 backdrop-blur-xl">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-medium text-emerald-100">
                  Business Growth
                </p>
                <h3 className="mt-1 text-2xl font-extrabold">+28.5%</h3>
              </div>

              <div className="rounded-xl bg-emerald-300/20 p-2.5 text-emerald-200">
                <TrendingUp size={22} />
              </div>
            </div>

            {/* Chart */}
            <div className="mt-5 flex h-20 items-end gap-2">
              {[30, 45, 38, 62, 52, 72, 65, 90].map((height, index) => (
                <div
                  key={index}
                  className="flex-1 rounded-t-md bg-gradient-to-t from-emerald-400/50 to-emerald-200"
                  style={{ height: `${height}%` }}
                />
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-white/15 pt-3">
              <span className="text-[10px] text-emerald-100/70">
                Performance overview
              </span>
              <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-200">
                <ArrowUpRight size={12} />
                Growing
              </span>
            </div>
          </div>

          {/* Floating cards */}
          <div className="absolute -left-2 top-4 z-20 flex items-center gap-2 rounded-xl border border-white/20 bg-white/15 p-3 shadow-xl backdrop-blur-xl">
            <div className="rounded-lg bg-emerald-300/20 p-2 text-emerald-200">
              <Rocket size={17} />
            </div>
            <div>
              <p className="text-[10px] text-emerald-100/70">
                Business
              </p>
              <p className="text-xs font-bold">Growing fast</p>
            </div>
          </div>

          <div className="absolute -bottom-1 right-0 z-20 flex items-center gap-2 rounded-xl border border-white/20 bg-white/15 p-3 shadow-xl backdrop-blur-xl">
            <div className="rounded-lg bg-amber-300/20 p-2 text-amber-200">
              <Zap size={17} />
            </div>
            <div>
              <p className="text-[10px] text-emerald-100/70">
                Smart tools
              </p>
              <p className="text-xs font-bold">Work smarter</p>
            </div>
          </div>

          {/* Decorative icon */}
          <div className="absolute -right-1 top-0 text-emerald-200/50">
            <BarChart3 size={25} />
          </div>
        </div>
      </div>
    </section>
  );
}
