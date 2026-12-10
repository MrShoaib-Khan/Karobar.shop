import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { FaWhatsapp } from "react-icons/fa";

import { cta } from "./cta";
import { SITE, whatsAppLink } from "./site";

export default function FinalCTA() {
  const wa = whatsAppLink();
  return (
    <section className="bg-white px-4 pb-16 sm:px-6 sm:pb-20">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-600 to-emerald-800 px-5 py-12 text-center text-white shadow-xl shadow-emerald-900/20 sm:px-10 sm:py-16">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" aria-hidden />
        <p lang="ur" dir="rtl" className="[font-family:'Noto_Nastaliq_Urdu','Jameel_Noori_Nastaleeq','Noto_Naskh_Arabic',serif] text-xl leading-[2] text-emerald-50 sm:text-3xl">
          {SITE.taglineUrdu}
        </p>
        <h2 className="mx-auto mt-2 max-w-3xl text-[1.75rem] font-extrabold leading-tight sm:text-4xl">Ready to run your shop the easy way?</h2>
        <p className="mx-auto mt-3 max-w-xl text-emerald-50/90">Join the beta — free while we build Karobar.shop together with our first sellers.</p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link href="/auth/register" className={cta("light")}>
            Create your free account <ArrowRight size={18} aria-hidden />
          </Link>
          {wa ? (
            <a href={wa} target="_blank" rel="noopener noreferrer" className={cta("glass")}>
              <FaWhatsapp size={18} aria-hidden /> Chat on WhatsApp
            </a>
          ) : (
            <Link href="/contact" className={cta("glass")}>
              Talk to us
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
