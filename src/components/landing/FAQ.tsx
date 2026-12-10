import { ChevronDown } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { SectionHeading } from "./SectionHeading";

const FAQS: { q: string; a: ReactNode }[] = [
  {
    q: "Does it work with cash on delivery (COD)?",
    a: "Yes — COD is the default. You can set a COD limit, the courier comparison includes each courier's COD fee, and Karobar keeps track of the cash each courier has collected and still owes you, with an alert when a payment is late.",
  },
  {
    q: "Which couriers can I use?",
    a: "We compare TCS, Leopards, M&P and PostEx rates — weight, COD fee, fuel and remote-area charges included — and pick the cheapest for each parcel. Booking, labels and live tracking connect directly with PostEx and Leopards using your courier account; TCS and M&P are being connected next. You can always deliver yourself too.",
  },
  {
    q: "Does the AI really understand Urdu and Roman Urdu?",
    a: "Yes. It replies in the language your customer writes in — Urdu, English or Roman Urdu. It only quotes prices and stock from your own product list, never makes them up, and hands the chat to you when a customer asks for a person, complains or it isn't sure. For voice notes it politely asks the customer to type.",
  },
  {
    q: "How long does connecting WhatsApp and Instagram take?",
    a: "Meta (the company behind WhatsApp and Instagram) checks every business first. This usually takes a few working days, sometimes longer. Instagram needs a professional account linked to a Facebook page. Products, orders, couriers and payments all work while you wait, and you can test the AI assistant in the meantime.",
  },
  {
    q: "Can customers pay with JazzCash, EasyPaisa or bank transfer?",
    a: "Yes. Each order can have a payment link where the customer pays by bank transfer or wallet and uploads the screenshot; you approve it in one tap. Direct wallet checkout switches on once your merchant account is connected.",
  },
  {
    q: "Is my data — and my customers' data — safe?",
    a: (
      <>
        Customer phone numbers and addresses are encrypted in our database, only you and the Karobar.shop team (for support) can see them, and you can delete a customer&apos;s data whenever they ask. Read our{" "}
        <Link href="/privacy" className="font-semibold text-emerald-700 underline-offset-2 hover:underline">
          privacy policy
        </Link>{" "}
        for details on where data is stored.
      </>
    ),
  },
  {
    q: "How much does it cost?",
    a: "Beta sellers use Karobar.shop free. After the beta we agree a plan that fits your business — there is no fixed price list. Tell us about your shop with the form above.",
  },
  {
    q: "Do I need a website or a laptop?",
    a: "No. Karobar.shop works in your phone's browser. Your customers keep messaging you on WhatsApp and Instagram, like today.",
  },
];

/** Native <details> accordion — no JavaScript needed. */
export default function FAQ() {
  return (
    <section id="faq" className="scroll-mt-20 bg-white py-16 sm:py-20">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <SectionHeading eyebrow="FAQ" title="Questions sellers ask us" />
        <div className="mt-10 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white shadow-card">
          {FAQS.map((f) => (
            <details key={f.q} className="group px-4 sm:px-6">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-left text-[15px] font-bold text-slate-900 [&::-webkit-details-marker]:hidden">
                {f.q}
                <ChevronDown size={20} className="shrink-0 text-slate-400 transition group-open:rotate-180" aria-hidden />
              </summary>
              <div className="-mt-1 pb-5 text-sm leading-relaxed text-slate-600">{f.a}</div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
