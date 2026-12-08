
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ShoppingBag,
  Link2,
  ShieldCheck,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Loader2,
} from "lucide-react";

import { FaInstagram as Instagram, FaWhatsapp as MessageCircle } from "react-icons/fa";

export default function ConnectSocialPage() {
  const router = useRouter();

  const [countryCode, setCountryCode] = useState("+92");
  const [whatsapp, setWhatsapp] = useState("");
  const [whatsappConnected, setWhatsappConnected] = useState(false);
  const [instagramConnected, setInstagramConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [year, setYear] = useState<number | null>(null);

  useEffect(() => {
    const currentYear = new Date().getFullYear();
    setYear(currentYear);
  }, []);

  const handleInstagramConnect = () => {
    window.location.href =
      "/api/integrations/instagram/connect";
  };

  const handleContinue = async () => {
    setLoading(true);

    try {
      // Save WhatsApp number if provided
      if (whatsapp.trim()) {
        const response = await fetch(
          "/api/integrations/whatsapp",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              phoneNumber: `${countryCode}${whatsapp}`,
            }),
          }
        );

        if (!response.ok) {
          throw new Error("Could not save WhatsApp number");
        }

        setWhatsappConnected(true);
      }

      router.push("/dashboard");
    } catch (error) {
      console.error(error);
      alert("Unable to save your WhatsApp number. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleSkip = () => {
    router.push("/dashboard");
  };

  return (
    <main className="min-h-screen bg-white px-5 py-6 sm:px-8">

      <div className="mx-auto max-w-[1440px]">

        {/* Header */}
        <header className="flex items-center justify-between border-b border-slate-100 pb-5">

          <div className="flex items-center gap-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-gradient-to-br from-green-400 to-green-700 text-white shadow-md">
              <ShoppingBag size={29} />
            </div>

            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                Karobar<span className="text-green-600">.shop</span>
              </h1>

              <p className="text-sm text-slate-600">
                Sell · Manage · Grow
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-green-300 px-4 py-2 text-sm font-semibold text-green-700">
            Step 2 of 2
            <CheckCircle2 size={18} className="fill-green-600 text-white" />
          </div>

        </header>

        {/* Main Content */}
        <section className="mx-auto max-w-5xl py-12 sm:py-16">

          {/* Heading */}
          <div className="mb-10 text-center">

            <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-full border-[7px] border-green-100 bg-gradient-to-br from-green-400 to-green-700 text-white shadow-lg">
              <Link2 size={34} />
            </div>

            <h2 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              Connect Your{" "}
              <span className="text-green-600">
                Social Accounts
              </span>
            </h2>

            <p className="mx-auto mt-3 max-w-2xl text-base leading-7 text-slate-600">
              Connect your channels to manage customer conversations
              and grow your business.
            </p>

          </div>

          {/* WhatsApp Card */}
          <div className="mb-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm transition hover:shadow-md sm:p-8">

            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">

              <div className="flex h-28 w-28 shrink-0 items-center justify-center self-center rounded-full bg-green-50 text-green-600 sm:self-auto">
                <MessageCircle size={66} strokeWidth={1.8} />
              </div>

              <div className="min-w-0 flex-1">

                <div className="flex flex-wrap items-center justify-between gap-3">

                  <h3 className="text-xl font-bold text-slate-900 sm:text-2xl">
                    WhatsApp Business
                  </h3>

                  <span className="rounded-full bg-green-50 px-4 py-2 text-sm font-semibold text-green-700">
                    {whatsappConnected ? "Connected" : "Optional"}
                  </span>

                </div>

                <p className="mt-2 text-sm leading-6 text-slate-600 sm:text-base">
                  Add your business number so customers can reach you
                  directly.
                </p>

                {/* Phone Input */}
                <div className="mt-4 flex h-14 overflow-hidden rounded-2xl border border-slate-200 transition focus-within:border-green-500 focus-within:ring-2 focus-within:ring-green-100">

                  <div className="relative flex shrink-0 items-center border-r border-slate-200">

                    <select
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value)}
                      className="h-full appearance-none bg-transparent py-3 pl-3 pr-9 text-sm font-medium text-slate-700 outline-none"
                    >
                      <option value="+92">🇵🇰 +92</option>
                      <option value="+1">🇺🇸 +1</option>
                      <option value="+44">🇬🇧 +44</option>
                      <option value="+91">🇮🇳 +91</option>
                      <option value="+971">🇦🇪 +971</option>
                      <option value="+966">🇸🇦 +966</option>
                    </select>

                    <ChevronDown
                      size={15}
                      className="pointer-events-none absolute right-3 text-slate-500"
                    />

                  </div>

                  <input
                    type="tel"
                    value={whatsapp}
                    onChange={(e) =>
                      setWhatsapp(e.target.value.replace(/[^\d]/g, ""))
                    }
                    placeholder="300 1234567"
                    className="h-full min-w-0 flex-1 bg-transparent px-4 text-base text-slate-900 outline-none placeholder:text-slate-400"
                  />

                </div>

                <p className="mt-2 text-xs text-slate-400">
                  Enter your WhatsApp number without the country code.
                </p>

              </div>
            </div>
          </div>

          {/* Instagram Card */}
          <div className="mb-7 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm transition hover:shadow-md sm:p-8">

            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">

              <div className="flex h-28 w-28 shrink-0 items-center justify-center self-center rounded-full bg-pink-50 text-pink-600 sm:self-auto">
                <Instagram size={66} strokeWidth={1.8} />
              </div>

              <div className="min-w-0 flex-1">

                <div className="flex flex-wrap items-center justify-between gap-3">

                  <h3 className="text-xl font-bold text-slate-900 sm:text-2xl">
                    Instagram Business
                  </h3>

                  <span className="rounded-full bg-green-50 px-4 py-2 text-sm font-semibold text-green-700">
                    {instagramConnected ? "Connected" : "Optional"}
                  </span>

                </div>

                <p className="mt-2 text-sm leading-6 text-slate-600 sm:text-base">
                  Connect your professional account to manage your
                  business presence.
                </p>

                <button
                  type="button"
                  onClick={handleInstagramConnect}
                  className="mt-4 flex h-14 w-full max-w-md items-center justify-center gap-3 rounded-2xl border-2 border-green-600 bg-white px-5 font-semibold text-slate-900 transition hover:bg-green-50"
                >
                  <Instagram size={22} className="text-pink-600" />
                  {instagramConnected
                    ? "Instagram Connected"
                    : "Connect Instagram"}
                  <ArrowRight size={19} />
                </button>

              </div>
            </div>
          </div>

          {/* Security Message */}
          <div className="flex flex-col items-center justify-center gap-3 rounded-3xl bg-green-50 px-5 py-5 text-center sm:flex-row">

            <ShieldCheck
              size={30}
              className="shrink-0 text-green-600"
            />

            <p className="text-sm font-semibold leading-6 text-green-700">
              Your account details are protected. You can connect
              these accounts later.
            </p>

          </div>

          {/* Footer Buttons */}
          <div className="mt-10 flex flex-col-reverse items-center justify-center gap-5 sm:flex-row">

            <button
              type="button"
              onClick={handleSkip}
              disabled={loading}
              className="px-6 py-3 font-semibold text-slate-600 transition hover:text-green-700 disabled:opacity-50"
            >
              Skip for now
            </button>

            <button
              type="button"
              onClick={handleContinue}
              disabled={loading}
              className="flex h-14 w-full max-w-sm items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-green-500 to-green-700 px-8 font-bold text-white shadow-lg shadow-green-600/20 transition hover:scale-[1.02] hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              {loading ? (
                <>
                  <Loader2 size={20} className="animate-spin" />
                  Please wait...
                </>
              ) : (
                <>
                  Continue to Dashboard
                  <ArrowRight size={21} />
                </>
              )}
            </button>

          </div>

        </section>

        {/* Footer */}
        <footer className="border-t border-slate-100 py-6 text-center text-sm text-slate-400">
          © {year ?? "2027"} Karobar.shop. All rights reserved.
        </footer>

      </div>
    </main>
  );
}
