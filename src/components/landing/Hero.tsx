import { ArrowRight, BadgeCheck, Bot, CheckCheck, Truck } from "lucide-react";
import Link from "next/link";
import { FaWhatsapp } from "react-icons/fa";

import { cn } from "@/lib/cn";

import { cta } from "./cta";
import { SITE } from "./site";

type Bubble = { from: "customer" | "ai"; text: string; time: string };

const CHAT: Bubble[] = [
  { from: "customer", text: "Assalam o alaikum! Ye lawn suit M size mein hai?", time: "9:41" },
  { from: "ai", text: "Walaikum assalam! Embroidered Lawn Suit 3pc — Rs 3,999. M size ke 6 pieces available hain. Order book kar doon?", time: "9:41" },
  { from: "customer", text: "Ji, Lahore bhej dein. Cash on delivery.", time: "9:42" },
  { from: "ai", text: "Done! Order KRB-1024 book ho gaya. Total Rs 4,249 (delivery samet). Shukriya!", time: "9:42" },
];

/** WhatsApp-style chat showing the AI assistant booking an order (static markup). */
function ChatMockup() {
  return (
    <div className="relative mx-auto w-full max-w-[360px]">
      <div className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-2xl shadow-emerald-900/15">
        <div className="flex items-center gap-3 bg-[#075e54] px-4 py-3 text-white">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-xs font-bold" aria-hidden>
            AB
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">Ayesha&apos;s Boutique</p>
            <p className="flex items-center gap-1 text-[11px] text-emerald-100">
              <Bot size={12} aria-hidden /> AI assistant · online
            </p>
          </div>
          <FaWhatsapp size={20} aria-hidden className="text-emerald-200" />
        </div>
        <ol className="space-y-2 bg-[#efeae2] px-3 pb-5 pt-4 lg:pb-16" aria-label="Example chat between a customer and the AI assistant">
          {CHAT.map((b, i) => (
            <li key={i} className={cn("flex", b.from === "ai" ? "justify-end" : "justify-start")}>
              <p
                className={cn(
                  "max-w-[85%] rounded-2xl px-3 py-2 text-[13px] leading-snug text-slate-800 shadow-sm",
                  b.from === "ai" ? "rounded-tr-md bg-[#d9fdd3]" : "rounded-tl-md bg-white"
                )}
              >
                <span className="sr-only">{b.from === "ai" ? "AI assistant: " : "Customer: "}</span>
                {b.text}
                <span className="ml-2 inline-flex translate-y-0.5 items-center gap-0.5 align-baseline text-[10px] text-slate-500">
                  {b.time}
                  {b.from === "ai" && <CheckCheck size={13} className="text-sky-500" aria-hidden />}
                </span>
              </p>
            </li>
          ))}
        </ol>
      </div>

      {/* Floating cards (from md up there is room around the phone). */}
      <div className="absolute -bottom-10 -left-20 hidden w-52 rounded-2xl border border-slate-200 bg-white p-3 shadow-pop lg:block" aria-hidden>
        <p className="text-[11px] font-semibold text-slate-500">New order</p>
        <p className="mt-0.5 text-sm font-bold text-slate-900">KRB-1024 · Rs 4,249</p>
        <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200 ring-inset">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Pending
        </span>
      </div>
      <div className="absolute -right-16 -top-12 hidden w-56 rounded-2xl border border-slate-200 bg-white p-3 shadow-pop lg:block" aria-hidden>
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
          <Truck size={13} /> Cheapest courier
        </p>
        <p className="mt-0.5 text-sm font-bold text-slate-900">PostEx · Rs 230</p>
        <p className="text-[11px] text-slate-500">vs Leopards Rs 255 · TCS Rs 290</p>
      </div>
    </div>
  );
}

export default function Hero() {
  return (
    <section id="top" className="relative overflow-hidden bg-gradient-to-b from-emerald-50 via-white to-white">
      <div className="pointer-events-none absolute -top-24 right-[-10%] h-72 w-72 rounded-full bg-emerald-200/40 blur-3xl" aria-hidden />
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-8 sm:px-6 sm:pt-12 lg:grid-cols-[1.1fr_1fr] lg:gap-12 lg:pb-20 lg:pt-16">
        <div className="relative">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-3 py-1 text-xs font-semibold text-emerald-800 shadow-sm">
            <BadgeCheck size={14} aria-hidden /> Made for Pakistani online sellers
          </p>
          <h1 className="mt-4 text-[2.15rem] font-extrabold leading-[1.1] tracking-tight text-slate-950 sm:text-5xl lg:text-[3.4rem]">
            Sell on WhatsApp &amp; Instagram. <span className="text-emerald-600">We handle the rest.</span>
          </h1>
          <p lang="ur" dir="rtl" className="mt-4 text-right [font-family:'Noto_Nastaliq_Urdu','Jameel_Noori_Nastaleeq','Noto_Naskh_Arabic',serif] text-2xl font-semibold leading-[2] text-emerald-800 sm:text-[1.7rem] lg:text-left">
            {SITE.taglineUrdu}
          </p>
          <p className="mt-1 text-sm font-medium italic text-emerald-700">{SITE.tagline}</p>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
            Products, orders, couriers and payments in one place — with an AI assistant that answers your customers in Urdu, English or Roman Urdu and books their orders for you.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link href="/auth/register" className={cta("primary")}>
              Start free <ArrowRight size={18} aria-hidden />
            </Link>
            <Link href="/#how-it-works" className={cta("secondary")}>
              See how it works
            </Link>
          </div>
          <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
            {["Free for beta sellers", "No card needed", "Works on your phone"].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <CheckCheck size={16} className="text-emerald-600" aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </div>
        <ChatMockup />
      </div>
    </section>
  );
}
