import { Bot, Boxes, CreditCard, MapPinned, MessagesSquare, RotateCcw, ShoppingCart, Truck, type LucideIcon } from "lucide-react";

import { SectionHeading } from "./SectionHeading";

const FEATURES: { icon: LucideIcon; title: string; text: string; tone: string }[] = [
  {
    icon: Boxes,
    title: "Products & stock",
    text: "Add products from your phone with up to 5 photos, sizes and colours. Stock goes down with every order and you get a low-stock alert. Import a whole catalogue from a CSV.",
    tone: "bg-emerald-50 text-emerald-700",
  },
  {
    icon: MessagesSquare,
    title: "WhatsApp + Instagram inbox",
    text: "Every chat from your WhatsApp Business number and Instagram DMs in one inbox. Jump in and reply yourself whenever you want.",
    tone: "bg-green-50 text-green-700",
  },
  {
    icon: Bot,
    title: "AI assistant that books orders",
    text: "Answers in Urdu, English or Roman Urdu, even while you are busy. It quotes only your real prices and stock, collects name, phone and address, books the order — and hands the chat to you when needed.",
    tone: "bg-violet-50 text-violet-700",
  },
  {
    icon: ShoppingCart,
    title: "Orders, simply",
    text: "All orders in one list with a clear timeline: confirm, pack, ship, deliver. Stock is reserved the moment an order is placed, so you never sell the last piece twice.",
    tone: "bg-blue-50 text-blue-700",
  },
  {
    icon: Truck,
    title: "Cheapest courier, with COD",
    text: "Compare PostEx and Leopards — COD fee, fuel and remote-area charges included — and book the cheapest. Print labels and track every parcel. TCS, M&P and Trax coming soon.",
    tone: "bg-amber-50 text-amber-700",
  },
  {
    icon: CreditCard,
    title: "COD, JazzCash & bank",
    text: "Send customers a payment link for wallet or bank transfer, check screenshots in one tap, and see which COD money each courier still owes you.",
    tone: "bg-teal-50 text-teal-700",
  },
  {
    icon: RotateCcw,
    title: "Returns & fake-order protection",
    text: "Handle returns, exchanges and refunds with your own return policy. A risk score warns you about customers who refuse parcels, and you can block repeat offenders.",
    tone: "bg-orange-50 text-orange-700",
  },
  {
    icon: MapPinned,
    title: "Tracking page for customers",
    text: "Every order gets a tracking link. Customers see where their parcel is and can ask for a return — fewer “order kahan hai?” messages for you.",
    tone: "bg-sky-50 text-sky-700",
  },
];

export default function Features() {
  return (
    <section id="features" className="scroll-mt-20 bg-white py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading eyebrow="Features" title="Everything a home business needs" text="One app instead of five notebooks, three WhatsApp groups and a calculator." />
        <ul className="mt-10 grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
          {FEATURES.map(({ icon: Icon, title, text, tone }) => (
            <li key={title} className="flex gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-card transition hover:border-emerald-200 hover:shadow-md sm:block sm:p-5">
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone}`}>
                <Icon size={22} aria-hidden />
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 sm:mt-4">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600 sm:mt-1.5">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
