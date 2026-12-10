import { ArrowRight, Check, Sparkles } from "lucide-react";
import Link from "next/link";
import { FaWhatsapp } from "react-icons/fa";

import { cta } from "./cta";
import ContactForm from "./ContactForm";
import { SectionHeading } from "./SectionHeading";
import { whatsAppLink } from "./site";

const INCLUDED = [
  "Every feature — AI assistant, inbox, couriers, payments, returns",
  "Courier rates shown before you book, no hidden charges",
  "Your data stays yours — export orders and products to CSV any time",
  "Help on WhatsApp, in Urdu or English",
];

/** PLAN D7: no public price list. Beta is free; after that a plan agreed per business. */
export default function Pricing() {
  const wa = whatsAppLink("Assalam o alaikum! I'd like to know about Karobar.shop pricing for my business.");
  return (
    <section id="pricing" className="scroll-mt-20 bg-surface py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading eyebrow="Pricing" title="Custom pricing for every business" text="No fixed packages. Your plan depends on how you sell — and beta sellers use Karobar.shop free." />
        <div className="mt-10 grid gap-4 lg:grid-cols-[1fr_1.15fr] lg:gap-6">
          <div className="flex flex-col rounded-3xl bg-gradient-to-br from-[#003d35] via-sidebar to-sidebar-dark p-6 text-white shadow-xl shadow-emerald-950/20 sm:p-8">
            <p className="inline-flex w-fit items-center gap-1.5 rounded-full bg-lime-300 px-3 py-1 text-xs font-bold text-emerald-950">
              <Sparkles size={14} aria-hidden /> Beta sellers: free
            </p>
            <p className="mt-5 text-2xl font-extrabold leading-snug sm:text-3xl">Start free today. Pay later, only a plan that fits you.</p>
            <p className="mt-3 text-sm leading-relaxed text-emerald-100/85">
              We are onboarding a small group of sellers first. During the beta everything is free. After that we agree a simple plan based on your order volume — told to you upfront.
            </p>
            <ul className="mt-6 space-y-3 text-sm">
              {INCLUDED.map((t) => (
                <li key={t} className="flex gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/20 text-emerald-300">
                    <Check size={13} strokeWidth={3} aria-hidden />
                  </span>
                  <span className="text-emerald-50">{t}</span>
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row lg:mt-auto lg:pt-8">
              <Link href="/auth/register" className={cta("light")}>
                Start free <ArrowRight size={18} aria-hidden />
              </Link>
              {wa && (
                <a href={wa} target="_blank" rel="noopener noreferrer" className={cta("glass")}>
                  <FaWhatsapp size={18} aria-hidden /> WhatsApp us
                </a>
              )}
            </div>
          </div>

          <div id="contact" className="scroll-mt-20 rounded-3xl border border-slate-200 bg-white p-5 shadow-card sm:p-8">
            <h3 className="text-xl font-extrabold text-slate-950">Talk to us about your business</h3>
            <p className="mt-1 mb-5 text-sm text-slate-600">Tell us a little about your shop. We reply on WhatsApp within one working day.</p>
            <ContactForm />
          </div>
        </div>
      </div>
    </section>
  );
}
