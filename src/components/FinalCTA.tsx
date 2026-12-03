
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Sparkles,
  Store,
} from "lucide-react";

export default function FinalCTA() {
  const benefits = [
    "Easy store setup",
    "Manage products and orders",
    "Grow your business online",
  ];

  return (
    <section className="bg-[#f8fffc] px-5 py-20 sm:px-8 lg:px-16">
      <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-emerald-600 px-6 py-16 text-center shadow-2xl shadow-emerald-900/10 sm:px-12 sm:py-20 lg:px-20">
        {/* Decorative Background */}
        <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-emerald-400/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -right-20 h-96 w-96 rounded-full bg-teal-300/30 blur-3xl" />

        <div className="relative z-10 mx-auto max-w-3xl">
          {/* Badge */}
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm font-medium text-white backdrop-blur-sm">
            <Sparkles size={16} />
            Start your business journey
          </div>

          {/* Heading */}
          <h2 className="text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl lg:text-5xl">
            Ready to take your
            <span className="block text-emerald-100">
              business online?
            </span>
          </h2>

          {/* Description */}
          <p className="mx-auto mt-6 max-w-2xl text-base leading-7 text-emerald-50 sm:text-lg">
            Everything you need to manage your online business in one place.
            Start building, managing, and growing with Karobar.shop.
          </p>

          {/* Benefits */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
            {benefits.map((benefit) => (
              <div
                key={benefit}
                className="flex items-center gap-2 text-sm font-medium text-white"
              >
                <CheckCircle2 size={17} className="text-emerald-200" />
                {benefit}
              </div>
            ))}
          </div>

          {/* CTA Buttons */}
          <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
            <Link
              href="/auth/register"
              className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-7 py-4 font-bold text-emerald-700 shadow-lg transition hover:-translate-y-1 hover:bg-emerald-50 sm:w-auto"
            >
              <Store size={19} />
              Get Started Free
              <ArrowRight
                size={18}
                className="transition-transform group-hover:translate-x-1"
              />
            </Link>

            <Link
              href="#contact"
              className="inline-flex w-full items-center justify-center rounded-xl border border-white/30 bg-white/10 px-7 py-4 font-semibold text-white backdrop-blur-sm transition hover:bg-white/20 sm:w-auto"
            >
              Contact Sales
            </Link>
          </div>

          <p className="mt-6 text-sm text-emerald-100">
            Start your journey with Karobar.shop today.
          </p>
        </div>
      </div>
    </section>
  );
}
