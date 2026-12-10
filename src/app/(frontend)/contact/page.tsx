import { Mail, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import { FaWhatsapp } from "react-icons/fa";

import ContactForm from "@/components/landing/ContactForm";
import Footer from "@/components/landing/Footer";
import Navbar from "@/components/landing/Navbar";
import { SITE, whatsAppLink } from "@/components/landing/site";

export const metadata: Metadata = {
  title: "Contact us · Karobar.shop",
  description: "Talk to the Karobar.shop team about pricing for your business, the beta, or anything else. We reply on WhatsApp within one working day.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  const wa = whatsAppLink();
  return (
    <>
      <Navbar />
      <main id="main" className="flex-1 bg-surface">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-[1fr_1.4fr] lg:gap-10">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-600">Contact</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">Let&apos;s talk about your business</h1>
            <p className="mt-3 text-base leading-relaxed text-slate-600">
              Pricing is custom for every business, and beta sellers use Karobar.shop free. Tell us what you sell and how you sell it — we reply on WhatsApp within one working day.
            </p>
            <ul className="mt-6 space-y-3">
              {wa && (
                <li>
                  <a href={wa} target="_blank" rel="noopener noreferrer" className="flex min-h-14 items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-card hover:border-emerald-300">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#25d366] text-white">
                      <FaWhatsapp size={20} aria-hidden />
                    </span>
                    <span>
                      <span className="block text-sm font-bold text-slate-900">WhatsApp us</span>
                      <span className="block text-xs text-slate-500">Fastest — Urdu or English</span>
                    </span>
                  </a>
                </li>
              )}
              <li>
                <a href={`mailto:${SITE.email}`} className="flex min-h-14 items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-card hover:border-emerald-300">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    <Mail size={20} aria-hidden />
                  </span>
                  <span>
                    <span className="block text-sm font-bold text-slate-900">Email</span>
                    <span className="block text-xs text-slate-500">{SITE.email}</span>
                  </span>
                </a>
              </li>
              <li className="flex min-h-14 items-center gap-3 rounded-2xl border border-dashed border-slate-300 px-4 py-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
                  <MessageCircle size={20} aria-hidden />
                </span>
                <span className="text-xs leading-relaxed text-slate-600">Already selling with us? Write from the phone number or email on your account so we can find it quickly.</span>
              </li>
            </ul>
          </div>
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-card sm:p-8">
            <h2 className="mb-5 text-xl font-extrabold text-slate-950">Send us a message</h2>
            <ContactForm source="contact_page" />
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
