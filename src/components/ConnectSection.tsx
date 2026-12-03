
import {
  ArrowRight,
  CheckCircle2,
  Sparkles,
  Zap,
  ShoppingBag,
} from "lucide-react";

import { FaInstagram as Instagram, FaWhatsapp as MessageCircle } from "react-icons/fa6";

const integrations = [
  {
    name: "WhatsApp Business",
    description:
      "Connect with your customers, manage conversations and simplify order communication directly through WhatsApp.",
    icon: MessageCircle,
    color: "bg-green-100 text-green-600",
    features: [
      "Direct customer communication",
      "Automated replies with AI",
      "Manage customer orders",
    ],
    label: "Stay connected",
  },
  {
    name: "Instagram",
    description:
      "Bring your Instagram business conversations closer to your store and make it easier to manage customer inquiries.",
    icon: Instagram,
    color: "bg-pink-100 text-pink-600",
    features: [
      "Connect your Instagram business",
      "Manage customer inquiries",
      "Simplify product conversations",
    ],
    label: "Grow your audience",
  },
];

export default function ConnectSection() {
  return (
    <section
      id="contact"
      className="relative overflow-hidden bg-white py-24"
    >
      <div className="absolute -left-40 top-20 h-80 w-80 rounded-full bg-green-100/50 blur-3xl" />
      <div className="absolute -right-40 bottom-0 h-96 w-96 rounded-full bg-emerald-100/50 blur-3xl" />

      <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-green-100 bg-green-50 px-4 py-2 text-sm font-semibold text-green-700">
            <Zap size={15} />
            Powerful Integrations
          </span>

          <h2 className="mt-6 text-4xl font-extrabold leading-tight tracking-tight text-slate-950 sm:text-5xl">
            Your business.
            <br />
            <span className="text-green-600">
              All connected in one place.
            </span>
          </h2>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">
            Connect your favorite platforms with Karobar.shop.
            Manage conversations, simplify customer interactions
            and grow your business without switching between apps.
          </p>
        </div>

        <div className="mt-16 grid gap-8 lg:grid-cols-2">
          {integrations.map((item) => {
            const Icon = item.icon;

            return (
              <div
                key={item.name}
                className="group rounded-3xl border border-slate-200 bg-white p-8 shadow-sm transition duration-300 hover:-translate-y-1 hover:border-green-200 hover:shadow-xl hover:shadow-green-100/50 sm:p-10"
              >
                <div className="flex items-center justify-between">
                  <div
                    className={`flex h-16 w-16 items-center justify-center rounded-2xl ${item.color}`}
                  >
                    <Icon size={32} />
                  </div>

                  <span className="rounded-full border border-green-100 bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700">
                    {item.label}
                  </span>
                </div>

                <h3 className="mt-7 text-2xl font-extrabold text-slate-950">
                  {item.name}
                </h3>

                <p className="mt-3 max-w-lg text-sm leading-7 text-slate-600 sm:text-base">
                  {item.description}
                </p>

                <div className="my-7 border-t border-slate-100" />

                <ul className="space-y-4">
                  {item.features.map((feature) => (
                    <li
                      key={feature}
                      className="flex items-center gap-3 text-sm font-medium text-slate-700"
                    >
                      <CheckCircle2
                        size={19}
                        className="shrink-0 text-green-600"
                      />
                      {feature}
                    </li>
                  ))}
                </ul>

                <a
                  href="/register"
                  className="mt-9 inline-flex items-center gap-2 rounded-full bg-green-600 px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-green-200 transition hover:bg-green-700"
                >
                  Get Started Free
                  <ArrowRight size={17} />
                </a>
              </div>
            );
          })}
        </div>

        <div className="mt-16 overflow-hidden rounded-3xl bg-green-600 px-7 py-12 text-center shadow-xl shadow-green-100 sm:px-12 sm:py-16">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 text-white">
            <ShoppingBag size={29} />
          </div>

          <h3 className="mt-6 text-3xl font-extrabold text-white sm:text-4xl">
            Ready to grow your business?
          </h3>

          <p className="mx-auto mt-4 max-w-xl leading-7 text-green-50">
            Start managing your store, connecting with customers
            and automating your business with Karobar.shop.
          </p>

          <a
            href="/register"
            className="mt-8 inline-flex items-center gap-2 rounded-full bg-white px-8 py-4 text-sm font-bold text-green-700 shadow-lg transition hover:bg-green-50"
          >
            Start Your Free Trial
            <ArrowRight size={18} />
          </a>

          <p className="mt-5 text-xs text-green-100">
            <Sparkles size={13} className="mr-1 inline" />
            No credit card required
          </p>
        </div>
      </div>
    </section>
  );
}
