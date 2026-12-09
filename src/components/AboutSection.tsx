
import {
  ArrowRight,
  CheckCircle2,
  ShoppingBag,
  Bot,
  Package,
  TrendingUp,
  Users,
  Zap,
  Heart,
} from "lucide-react";

import {FaInstagram as Instagram, FaWhatsapp as MessageCircle} from "react-icons/fa";

const features = [
  {
    icon: ShoppingBag,
    title: "Manage Your Store",
    description:
      "Manage products, stock, prices and orders from one simple platform.",
  },
  {
    icon: MessageCircle,
    title: "Connect With Customers",
    description:
      "Bring your WhatsApp and Instagram business communication together.",
  },
  {
    icon: Bot,
    title: "AI-Powered Automation",
    description:
      "Save time with intelligent customer replies and order assistance.",
  },
];

const stats = [
  { value: "01", label: "Unified Platform" },
  { value: "24/7", label: "Business Access" },
  { value: "100%", label: "Growth Focused" },
];

export default function AboutSection() {
  return (
    <section
      id="about"
      className="relative overflow-hidden bg-white py-24"
    >
      {/* Background Decoration */}
      <div className="pointer-events-none absolute -right-40 top-20 h-96 w-96 rounded-full bg-green-50 blur-3xl" />
      <div className="pointer-events-none absolute -left-40 bottom-0 h-80 w-80 rounded-full bg-emerald-50 blur-3xl" />

      <div className="relative mx-auto max-w-7xl px-5 sm:px-8">

        {/* Main About Content */}
        <div className="grid items-center gap-16 lg:grid-cols-2">

          {/* Left Content */}
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-green-100 bg-green-50 px-4 py-2 text-sm font-semibold text-green-700">
              <Heart size={15} />
              About Karobar.shop
            </span>

            <h2 className="mt-6 text-4xl font-extrabold leading-tight tracking-tight text-slate-950 sm:text-5xl">
              Empowering Every
              <br />
              <span className="text-green-600">
                Business to Grow.
              </span>
            </h2>

            <p className="mt-6 text-base leading-8 text-slate-600">
              Running a business shouldn&apos;t be complicated.
              That&apos;s why we created Karobar.shop — an
              all-in-one business platform designed to help
              entrepreneurs manage their stores, connect with
              customers and grow their businesses effortlessly.
            </p>

            <p className="mt-4 text-base leading-8 text-slate-600">
              From managing products and tracking orders to
              connecting WhatsApp, Instagram and using AI-powered
              automation, everything you need is available in
              one simple place.
            </p>

            {/* Benefits */}
            <div className="mt-8 space-y-4">
              {[
                "Everything your business needs in one place",
                "Simple tools designed for everyone",
                "Smarter customer communication",
                "Powerful features to support business growth",
              ].map((item) => (
                <div key={item} className="flex items-center gap-3">
                  <CheckCircle2
                    size={20}
                    className="shrink-0 text-green-600"
                  />
                  <span className="text-sm font-medium text-slate-700">
                    {item}
                  </span>
                </div>
              ))}
            </div>

            <a
              href="#features"
              className="mt-9 inline-flex items-center gap-2 rounded-full bg-green-600 px-8 py-4 text-sm font-bold text-white shadow-lg shadow-green-200 transition hover:-translate-y-1 hover:bg-green-700"
            >
              Explore Our Features
              <ArrowRight size={18} />
            </a>
          </div>

          {/* Right Visual */}
          <div className="relative mx-auto w-full max-w-xl">

            {/* Main Background */}
            <div className="absolute inset-8 rounded-[3rem] bg-gradient-to-br from-green-100 via-emerald-50 to-green-200" />

            <div className="relative space-y-5 p-5 sm:p-8">

              {/* Dashboard Card */}
              <div className="rounded-3xl border border-white bg-white p-6 shadow-xl shadow-green-900/5 sm:p-8">

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-green-600 text-white">
                      <ShoppingBag size={23} />
                    </div>

                    <div>
                      <h3 className="font-extrabold text-slate-950">
                        Karobar.shop
                      </h3>
                      <p className="text-xs text-slate-500">
                        Your Business Hub
                      </p>
                    </div>
                  </div>

                  <span className="rounded-full bg-green-50 px-3 py-1.5 text-xs font-bold text-green-700">
                    All in One
                  </span>
                </div>

                {/* Dashboard Stats */}
                <div className="mt-8 grid grid-cols-2 gap-4">
                  <div className="rounded-2xl bg-blue-50 p-4">
                    <Package className="text-blue-600" size={23} />
                    <p className="mt-4 text-xs text-slate-500">
                      Products
                    </p>
                    <h4 className="mt-1 text-xl font-extrabold text-slate-950">
                      Manage
                    </h4>
                  </div>

                  <div className="rounded-2xl bg-green-50 p-4">
                    <TrendingUp className="text-green-600" size={23} />
                    <p className="mt-4 text-xs text-slate-500">
                      Business
                    </p>
                    <h4 className="mt-1 text-xl font-extrabold text-slate-950">
                      Grow
                    </h4>
                  </div>

                  <div className="rounded-2xl bg-orange-50 p-4">
                    <Users className="text-orange-500" size={23} />
                    <p className="mt-4 text-xs text-slate-500">
                      Customers
                    </p>
                    <h4 className="mt-1 text-xl font-extrabold text-slate-950">
                      Connect
                    </h4>
                  </div>

                  <div className="rounded-2xl bg-purple-50 p-4">
                    <Bot className="text-purple-600" size={23} />
                    <p className="mt-4 text-xs text-slate-500">
                      AI Agent
                    </p>
                    <h4 className="mt-1 text-xl font-extrabold text-slate-950">
                      Automate
                    </h4>
                  </div>
                </div>

                {/* Integrations */}
                <div className="mt-6 rounded-2xl border border-slate-100 p-4">
                  <p className="text-sm font-bold text-slate-900">
                    Your Connected Platforms
                  </p>

                  <div className="mt-4 flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-green-100 text-green-600">
                      <MessageCircle size={23} />
                    </div>

                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-pink-100 text-pink-600">
                      <Instagram size={23} />
                    </div>

                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-purple-100 text-purple-600">
                      <Bot size={23} />
                    </div>

                    <div className="ml-auto text-right">
                      <span className="flex items-center gap-1 text-xs font-bold text-green-600">
                        <CheckCircle2 size={14} />
                        Integrated
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Floating Card */}
              <div className="ml-auto flex max-w-xs items-center gap-3 rounded-2xl border border-green-100 bg-white p-4 shadow-xl shadow-green-900/10">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-green-100 text-green-600">
                  <Zap size={23} />
                </div>

                <div>
                  <p className="text-sm font-extrabold text-slate-900">
                    Work Smarter
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Everything in one place
                  </p>
                </div>
              </div>

            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="mt-24 grid gap-5 border-t border-slate-100 pt-12 sm:grid-cols-3">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl bg-slate-50 px-6 py-8 text-center transition hover:bg-green-50"
            >
              <h3 className="text-4xl font-extrabold text-green-600">
                {stat.value}
              </h3>
              <p className="mt-2 text-sm font-semibold text-slate-600">
                {stat.label}
              </p>
            </div>
          ))}
        </div>

      </div>
    </section>
  );
}
