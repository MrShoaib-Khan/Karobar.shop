
"use client";

import { useState } from "react";
import { Check, ArrowRight, Sparkles } from "lucide-react";

const plans = [
  {
    name: "Starter",
    description: "Perfect for small businesses getting started.",
    monthly: 0,
    yearly: 0,
    popular: false,
    features: [
      "Create your online store",
      "Up to 25 products",
      "WhatsApp integration",
      "Basic order management",
      "Basic store analytics",
      "Community support",
    ],
  },
  {
    name: "Growth",
    description: "Everything you need to grow your business.",
    monthly: 1499,
    yearly: 1199,
    popular: true,
    features: [
      "Everything in Starter",
      "Unlimited products",
      "WhatsApp & Instagram integration",
      "AI-powered auto replies",
      "Advanced order management",
      "Sales analytics",
      "Priority support",
    ],
  },
  {
    name: "Business",
    description: "Advanced tools for growing businesses.",
    monthly: 2999,
    yearly: 2399,
    popular: false,
    features: [
      "Everything in Growth",
      "Multiple team members",
      "Advanced AI agent",
      "Automated order processing",
      "Advanced business analytics",
      "Priority customer support",
      "Premium features",
    ],
  },
];

export default function PricingSection() {
  const [yearly, setYearly] = useState(false);

  return (
    <section id="pricing" className="bg-white py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="mx-auto mb-14 max-w-2xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-green-100 bg-green-50 px-4 py-2 text-sm font-semibold text-green-700">
            <Sparkles size={15} />
            Simple & Transparent Pricing
          </span>

          <h2 className="mt-6 text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl">
            Plans that grow with{" "}
            <span className="text-green-600">your business.</span>
          </h2>

          <p className="mt-5 text-base leading-7 text-slate-600 sm:text-lg">
            Start for free and upgrade whenever your business needs more.
            No hidden charges, just powerful business tools.
          </p>

          <div className="mt-8 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 p-1.5">
            <button
              onClick={() => setYearly(false)}
              className={`rounded-full px-5 py-2.5 text-sm font-semibold transition ${
                !yearly
                  ? "bg-white text-green-700 shadow-sm"
                  : "text-slate-500"
              }`}
            >
              Monthly
            </button>

            <button
              onClick={() => setYearly(true)}
              className={`flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition ${
                yearly
                  ? "bg-white text-green-700 shadow-sm"
                  : "text-slate-500"
              }`}
            >
              Yearly
              <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700">
                Save 20%
              </span>
            </button>
          </div>
        </div>

        <div className="grid gap-7 lg:grid-cols-3">
          {plans.map((plan) => (
            <div
              key={plan.name}
              className={`relative flex flex-col rounded-3xl border p-7 transition duration-300 hover:-translate-y-1 hover:shadow-xl sm:p-8 ${
                plan.popular
                  ? "border-green-500 bg-white shadow-xl shadow-green-100/60"
                  : "border-slate-200 bg-white shadow-sm"
              }`}
            >
              {plan.popular && (
                <div className="absolute -top-4 left-1/2 -translate-x-1/2 rounded-full bg-green-600 px-5 py-2 text-xs font-bold text-white shadow-lg">
                  MOST POPULAR
                </div>
              )}

              <h3 className="text-xl font-bold text-slate-950">
                {plan.name}
              </h3>

              <p className="mt-2 min-h-12 text-sm leading-6 text-slate-500">
                {plan.description}
              </p>

              <div className="mt-7 flex items-end gap-1">
                <span className="text-4xl font-extrabold tracking-tight text-slate-950">
                  {plan.monthly === 0
                    ? "Free"
                    : `Rs. ${yearly ? plan.yearly : plan.monthly}`}
                </span>
                {plan.monthly !== 0 && (
                  <span className="pb-1 text-sm text-slate-500">
                    / month
                  </span>
                )}
              </div>

              {plan.monthly !== 0 && (
                <p className="mt-2 text-xs text-slate-400">
                  {yearly ? "Billed annually" : "Billed monthly"}
                </p>
              )}

              <a
                href="/register"
                className={`mt-8 flex items-center justify-center gap-2 rounded-full px-6 py-3.5 text-sm font-bold transition ${
                  plan.popular
                    ? "bg-green-600 text-white shadow-lg shadow-green-200 hover:bg-green-700"
                    : "border border-green-600 text-green-700 hover:bg-green-50"
                }`}
              >
                Get Started
                <ArrowRight size={17} />
              </a>

              <div className="my-7 border-t border-slate-100" />

              <p className="mb-5 text-sm font-bold text-slate-900">
                What&apos;s included:
              </p>

              <ul className="space-y-4">
                {plan.features.map((feature) => (
                  <li
                    key={feature}
                    className="flex items-start gap-3 text-sm text-slate-600"
                  >
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-green-100 text-green-700">
                      <Check size={13} strokeWidth={3} />
                    </span>
                    {feature}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
