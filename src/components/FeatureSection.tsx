
import {
  Package,
  MessageCircle,
  Bot,
  Truck,
  CreditCard,
  ClipboardList,
  CheckCheck,
  ShoppingBag,
  Phone,
  Video,
  MoreVertical,
  Send,
  Smile,
  Paperclip,
} from "lucide-react";

const features = [
  {
    title: "Product Management",
    description: "List products, manage stock and update prices easily.",
    icon: Package,
    color: "bg-emerald-100 text-emerald-600",
    shadow: "hover:shadow-emerald-200/60",
  },
  {
    title: "WhatsApp & Instagram",
    description: "Connect your channels and reach more customers.",
    icon: MessageCircle,
    color: "bg-green-100 text-green-600",
    shadow: "hover:shadow-green-200/60",
  },
  {
    title: "AI Agent",
    description: "Auto-reply, answer questions and book orders.",
    icon: Bot,
    color: "bg-blue-100 text-blue-600",
    shadow: "hover:shadow-blue-200/60",
  },
  {
    title: "Order Management",
    description: "Track orders from placement to delivery & returns.",
    icon: ClipboardList,
    color: "bg-orange-100 text-orange-600",
    shadow: "hover:shadow-orange-200/60",
  },
  {
    title: "Smart Shipping",
    description: "Get cheapest COD & prepaid rates across 4+ couriers.",
    icon: Truck,
    color: "bg-cyan-100 text-cyan-600",
    shadow: "hover:shadow-cyan-200/60",
  },
  {
    title: "Payments",
    description: "Accept COD and digital payments like JazzCash and Easypaisa.",
    icon: CreditCard,
    color: "bg-purple-100 text-purple-600",
    shadow: "hover:shadow-purple-200/60",
  },
];

function FeatureCard({
  feature,
}: {
  feature: (typeof features)[number];
}) {
  const Icon = feature.icon;

  return (
    <article
      className={`group flex min-h-[112px] items-start gap-3 rounded-2xl border border-slate-100 bg-white/90 p-4 shadow-[0_4px_15px_rgba(0,80,50,0.05)] transition duration-300 hover:-translate-y-1 hover:border-emerald-200 hover:shadow-lg ${feature.shadow}`}
    >
      <div
        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${feature.color} transition duration-300 group-hover:scale-110`}
      >
        <Icon size={25} strokeWidth={2} />
      </div>

      <div className="pt-1">
        <h3 className="text-[12px] font-extrabold text-slate-900 sm:text-sm">
          {feature.title}
        </h3>

        <p className="mt-2 text-[10px] leading-[1.7] text-slate-600 sm:text-[11px]">
          {feature.description}
        </p>
      </div>
    </article>
  );
}

function WhatsAppPhone() {
  return (
    <div className="relative mx-auto w-full max-w-[310px]">

      {/* Decorative circles */}
      <div className="absolute -left-8 top-20 h-24 w-24 rounded-full bg-green-200/50 blur-2xl" />
      <div className="absolute -right-5 bottom-10 h-28 w-28 rounded-full bg-emerald-200/60 blur-2xl" />

      {/* Decorative arrows */}
      <div className="absolute -left-9 top-10 z-20 rotate-[-25deg] text-5xl font-bold text-green-500">
        ↗
      </div>

      {/* Phone frame */}
      <div className="relative z-10 mx-auto w-[245px] rounded-[38px] border-[8px] border-slate-900 bg-slate-900 p-[3px] shadow-[0_25px_50px_rgba(0,50,30,0.25)] sm:w-[265px]">

        {/* Screen */}
        <div className="overflow-hidden rounded-[29px] bg-[#f4f0e9]">

          {/* Status bar */}
          <div className="flex h-7 items-center justify-between bg-[#075e50] px-5 text-[9px] font-semibold text-white">
            <span>9:41</span>
            <div className="flex gap-1">
              <span>●</span>
              <span>◔</span>
              <span>▰</span>
            </div>
          </div>

          {/* WhatsApp Header */}
          <div className="flex items-center gap-2 bg-[#075e50] px-3 pb-3 text-white">
            <span className="text-lg">‹</span>

            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-green-700">
              <ShoppingBag size={19} />
            </div>

            <div className="flex-1">
              <h3 className="text-[11px] font-bold">
                Karobar Shop
              </h3>
              <p className="text-[8px] text-green-100">
                Online
              </p>
            </div>

            <Video size={16} />
            <Phone size={15} />
            <MoreVertical size={15} />
          </div>

          {/* Chat background */}
          <div className="space-y-3 bg-[#efeae2] px-2.5 py-4">

            <div className="mx-auto w-fit rounded-md bg-[#fff5d9] px-3 py-1 text-[8px] text-slate-600 shadow-sm">
              TODAY
            </div>

            {/* Customer message */}
            <div className="ml-auto max-w-[88%] rounded-xl rounded-tr-none bg-[#d9fdd3] p-2.5 text-[10px] text-slate-800 shadow-sm">
              Iski price kya hai?

              <div className="mt-1 text-right text-[8px] text-slate-500">
                11:24 <CheckCheck size={11} className="ml-1 inline text-blue-500" />
              </div>
            </div>

            {/* Business reply */}
            <div className="mr-auto max-w-[92%] rounded-xl rounded-tl-none bg-white p-2.5 text-[10px] text-slate-800 shadow-sm">
              <p>Ye product Rs. 2,500 ka hai.</p>

              {/* Product preview */}
              <div className="my-2 flex h-[105px] items-center justify-center rounded-lg bg-gradient-to-br from-slate-100 to-slate-200">
                <span className="text-6xl">👟</span>
              </div>

              <p>Order karna chahen?</p>

              <div className="mt-1 text-right text-[8px] text-slate-400">
                11:25
              </div>
            </div>

            {/* Customer confirmation */}
            <div className="ml-auto max-w-[90%] rounded-xl rounded-tr-none bg-[#d9fdd3] p-2.5 text-[10px] text-slate-800 shadow-sm">
              Haan, order kar do ❤️

              <div className="mt-1 text-right text-[8px] text-slate-500">
                11:26 <CheckCheck size={11} className="ml-1 inline text-blue-500" />
              </div>
            </div>

            {/* Order confirmation */}
            <div className="mr-auto max-w-[95%] rounded-xl rounded-tl-none bg-white p-2.5 text-[10px] text-slate-800 shadow-sm">
              <p className="font-semibold">
                📦 Order Confirmed! ✅
              </p>
              <p className="mt-1 text-[9px] text-slate-500">
                ORDER-1045
              </p>

              <div className="mt-1 text-right text-[8px] text-slate-400">
                11:27
              </div>
            </div>
          </div>

          {/* Message input */}
          <div className="flex items-center gap-2 bg-[#f0f0f0] px-2 py-2">
            <Smile size={17} className="text-slate-500" />
            <div className="flex-1 rounded-full bg-white px-3 py-2 text-[9px] text-slate-400">
              Message
            </div>
            <Paperclip size={16} className="text-slate-500" />
            <Send size={16} className="text-green-700" />
          </div>

        </div>

        {/* Phone notch */}
        <div className="absolute left-1/2 top-0 h-4 w-24 -translate-x-1/2 rounded-b-xl bg-slate-900" />
      </div>

      {/* Floating WhatsApp icon */}
      <div className="absolute -right-5 top-[55%] z-20 flex h-[66px] w-[66px] items-center justify-center rounded-2xl bg-gradient-to-br from-green-400 to-green-600 text-white shadow-xl shadow-green-700/30">
        <MessageCircle size={37} />
      </div>

      {/* Floating trust badge */}
      <div className="absolute -bottom-5 -left-8 z-20 rounded-xl border border-green-100 bg-white px-4 py-3 shadow-lg">
        <div className="flex items-center gap-2">
          <span className="text-xl">🟢</span>
          <div>
            <p className="text-[9px] font-bold text-slate-800">
              AI Powered Support
            </p>
            <p className="text-[8px] text-slate-500">
              Always ready for customers
            </p>
          </div>
        </div>
      </div>

    </div>
  );
}

export default function Features() {
  return (
    <section
      id="features"
      className="relative overflow-hidden bg-gradient-to-b from-white via-[#f7fffb] to-[#effcf6] px-5 py-20 sm:px-8 lg:py-24"
    >

      {/* Background decoration */}
      <div className="pointer-events-none absolute -left-32 top-32 h-72 w-72 rounded-full bg-emerald-100/50 blur-3xl" />
      <div className="pointer-events-none absolute -right-32 bottom-10 h-72 w-72 rounded-full bg-green-100/60 blur-3xl" />

      <div className="relative z-10 mx-auto max-w-[1200px]">

        {/* Section Heading */}
        <div className="mb-12 text-center">

          <div className="mb-4 flex items-center justify-center gap-5 text-green-600">
            <span className="h-px w-12 bg-green-500" />
            <span className="text-xl">★</span>
            <span className="h-px w-12 bg-green-500" />
          </div>

          <h2 className="text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
            Powerful Features for Your Business
          </h2>

          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Everything you need to run and grow your business in Pakistan
          </p>
        </div>

        {/* Feature Cards + Phone */}
        <div className="grid grid-cols-1 items-center gap-14 lg:grid-cols-[1.35fr_0.85fr] lg:gap-12">

          {/* Six Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {features.map((feature) => (
              <FeatureCard
                key={feature.title}
                feature={feature}
              />
            ))}
          </div>

          {/* Phone Mockup */}
          <div className="flex justify-center py-5">
            <WhatsAppPhone />
          </div>

        </div>
      </div>
    </section>
  );
}
