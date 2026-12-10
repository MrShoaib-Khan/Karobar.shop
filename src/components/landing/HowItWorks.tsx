import { SectionHeading } from "./SectionHeading";

const STEPS = [
  {
    title: "Sign up and add your products",
    text: "Phone number, business name, a few products with photos and prices. Takes a few minutes, right from your phone.",
  },
  {
    title: "Connect WhatsApp and Instagram",
    text: "Link your WhatsApp Business number and Instagram account. Meta's business check can take a few days — everything else works while you wait.",
  },
  {
    title: "Confirm, ship, get paid",
    text: "The AI books orders from chats. You confirm with one tap, book the cheapest courier, and track every rupee of COD until it reaches you.",
  },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20 bg-surface py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading eyebrow="How it works" title="Up and running in three steps" />
        <ol className="mt-10 grid gap-3 md:grid-cols-3 md:gap-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-card sm:p-6 md:block">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-base font-extrabold text-white" aria-hidden>
                {i + 1}
              </span>
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-slate-900 md:mt-4">{s.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600 md:mt-1.5">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
