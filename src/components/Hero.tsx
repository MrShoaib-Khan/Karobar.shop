
import {
  ArrowRight,
  Play,
  Check,
  ShoppingBag,
  Users,
  ShoppingCart,
  Package,
} from "lucide-react";
import { FaInstagram as Instagram } from "react-icons/fa";
import { FaWhatsapp as Whatsapp } from "react-icons/fa";

function PersonIllustration() {
  return (
    <svg
      viewBox="0 0 420 560"
      className="absolute bottom-0 left-0 z-10 h-[95%] w-full"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="shirt" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#087B50" />
          <stop offset="1" stopColor="#003F30" />
        </linearGradient>
        <linearGradient id="skin" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F6C39E" />
          <stop offset="1" stopColor="#C77C58" />
        </linearGradient>
        <linearGradient id="apron" x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#263D39" />
          <stop offset="1" stopColor="#111F20" />
        </linearGradient>
      </defs>

      {/* Body */}
      <path
        d="M70 560 L91 352 Q105 294 157 280 L270 280 Q325 301 346 365 L375 560Z"
        fill="url(#shirt)"
      />

      {/* Neck */}
      <path
        d="M173 233 L174 296 Q218 328 256 290 L249 229Z"
        fill="url(#skin)"
      />

      {/* Ears */}
      <ellipse cx="139" cy="171" rx="17" ry="26" fill="#D99A76" />
      <ellipse cx="277" cy="171" rx="17" ry="26" fill="#D99A76" />

      {/* Face */}
      <path
        d="M139 121 Q139 65 209 63 Q281 68 279 139 L269 209 Q251 263 207 270 Q160 260 145 210Z"
        fill="url(#skin)"
      />

      {/* Hair */}
      <path
        d="M130 159 Q102 100 137 53 Q159 12 220 21 Q280 24 293 79 Q301 109 282 150 L270 120 Q263 93 244 85 Q207 111 145 99 L139 149Z"
        fill="#171A20"
      />
      <path
        d="M135 100 Q158 43 209 40 Q249 39 276 79 Q239 65 212 78 Q172 100 135 100Z"
        fill="#292D32"
      />

      {/* Eyes */}
      <path d="M165 161 Q178 153 190 162" stroke="#29201D" strokeWidth="4" strokeLinecap="round"/>
      <path d="M226 162 Q239 153 252 161" stroke="#29201D" strokeWidth="4" strokeLinecap="round"/>

      {/* Eyebrows */}
      <path d="M163 143 Q179 134 193 143" stroke="#30221F" strokeWidth="5" strokeLinecap="round"/>
      <path d="M225 143 Q241 134 254 143" stroke="#30221F" strokeWidth="5" strokeLinecap="round"/>

      {/* Nose */}
      <path d="M208 165 L201 194 Q208 201 218 194" stroke="#A9654D" strokeWidth="3" strokeLinecap="round"/>

      {/* Smile */}
      <path d="M177 215 Q209 244 242 214" stroke="#783F34" strokeWidth="5" strokeLinecap="round"/>
      <path d="M184 216 Q210 236 236 216" fill="white"/>

      {/* Shirt collar */}
      <path d="M174 280 L205 327 L157 306 L148 281Z" fill="#0A5C40"/>
      <path d="M251 278 L207 327 L267 302 L274 279Z" fill="#0A5C40"/>

      {/* Apron */}
      <path
        d="M157 302 L256 302 L293 560 L121 560Z"
        fill="url(#apron)"
      />
      <path
        d="M174 298 Q207 336 245 298"
        stroke="#40544D"
        strokeWidth="9"
      />

      {/* Apron pocket */}
      <rect x="176" y="413" width="67" height="55" rx="9" fill="#1B302C" stroke="#52635B" strokeWidth="2"/>

      {/* Pointing arm */}
      <path
        d="M276 326 Q308 300 329 284 L380 264 Q391 258 397 264 Q401 272 390 279 L348 302 Q326 329 301 356Z"
        fill="url(#skin)"
      />
      <path
        d="M369 269 Q389 258 404 259 Q413 260 411 269 Q409 275 396 276 L379 281"
        fill="#E7AC87"
      />

      {/* Other arm */}
      <path
        d="M94 357 Q64 389 73 439 L102 500 L132 486 L113 421 L139 376Z"
        fill="#08734C"
      />
    </svg>
  );
}

function ShopIllustration() {
  return (
    <div className="absolute -right-2 top-12 hidden h-44 w-36 rotate-[-5deg] md:block">
      <div className="relative h-full rounded-t-xl border-[7px] border-sky-100 bg-white shadow-xl">
        <div className="absolute -top-5 left-0 flex h-10 w-full overflow-hidden rounded-t-lg">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className={`h-full flex-1 ${
                i % 2 === 0 ? "bg-green-600" : "bg-white"
              }`}
            />
          ))}
        </div>

        <div className="mt-7 flex gap-2 px-2">
          <div className="h-16 flex-1 border-4 border-sky-200 bg-gradient-to-br from-sky-400 to-blue-700" />
          <div className="h-16 flex-1 border-4 border-sky-200 bg-gradient-to-br from-sky-400 to-blue-700" />
        </div>

        <div className="absolute bottom-0 left-0 h-4 w-full bg-green-600" />
      </div>
    </div>
  );
}

function DashboardPreview() {
  return (
    <div className="absolute -bottom-1 right-0 z-20 w-[90%] max-w-[390px] rotate-[-3deg] rounded-2xl border border-emerald-100 bg-white/95 p-3 shadow-2xl shadow-emerald-900/20 backdrop-blur-sm sm:p-4">

      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-800">
          <ShoppingBag size={17} />
          Karobar.shop
        </div>
        <span className="text-xs text-emerald-600">↗</span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl bg-sky-50 p-2">
          <ShoppingCart className="mb-1 text-sky-500" size={17}/>
          <p className="text-[8px] text-slate-500">Total Sales</p>
          <h4 className="text-[10px] font-extrabold sm:text-xs">
            Rs.245,000
          </h4>
          <span className="text-[8px] font-bold text-green-600">↗ 12.5%</span>
        </div>

        <div className="rounded-xl bg-blue-50 p-2">
          <Package className="mb-1 text-blue-500" size={17}/>
          <p className="text-[8px] text-slate-500">Orders</p>
          <h4 className="text-xs font-extrabold">1,284</h4>
        </div>

        <div className="rounded-xl bg-orange-50 p-2">
          <Users className="mb-1 text-orange-500" size={17}/>
          <p className="text-[8px] text-slate-500">Customers</p>
          <h4 className="text-xs font-extrabold">856</h4>
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-slate-100 p-3">
        <h4 className="mb-3 text-[10px] font-bold text-slate-800">
          Sales Overview
        </h4>

        <div className="flex h-16 items-end justify-between gap-2 border-b border-slate-100 px-1">
          {[25, 42, 33, 60, 45, 70, 52, 85, 68, 95].map((height, i) => (
            <div
              key={i}
              className="flex-1 rounded-t-md bg-gradient-to-t from-emerald-400 to-green-300"
              style={{ height: `${height}%` }}
            />
          ))}
        </div>
      </div>

      <div className="absolute -bottom-4 right-0 rounded-xl bg-emerald-50 px-3 py-2 text-[9px] shadow-lg">
        👥 Trusted by <b>10,000+ Businesses!</b>
      </div>
    </div>
  );
}

export default function Hero() {
  return (
    <section
      id="home"
      className="relative mx-auto grid min-h-[570px] w-[94%] max-w-[1440px] grid-cols-1 items-center gap-8 overflow-hidden py-12 lg:grid-cols-2 lg:py-8"
    >
      {/* LEFT CONTENT */}
      <div className="relative z-30">

        <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-white px-3 py-2 text-[11px] font-bold text-emerald-900 shadow-sm">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100">
            ⚡
          </span>
          Pakistan&apos;s All-in-One Business Platform
        </div>

        <h1 className="text-4xl font-extrabold leading-[1.12] tracking-tight text-slate-950 sm:text-5xl xl:text-[55px]">
          Grow Your Business
          <br />
          with <span className="text-green-600">Karobar.shop</span>
        </h1>

        <p className="mt-5 max-w-[540px] text-sm leading-6 text-slate-700 sm:text-base">
          Manage your online store, connect WhatsApp & Instagram,
          get AI-powered support, track orders and more —
          all in one place!
        </p>

        {/* Features */}
        <div className="mt-6 space-y-3">
          {[
            "List Products with Stock & Prices",
            "Connect WhatsApp & Instagram",
            "AI Agent for Auto Replies & Orders",
          ].map((item) => (
            <div key={item} className="flex items-center gap-3 text-sm font-medium text-slate-800">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-green-600 text-white">
                <Check size={13} strokeWidth={3}/>
              </span>
              {item}
            </div>
          ))}
        </div>

        {/* Buttons */}
        <div className="mt-7 flex flex-wrap items-center gap-5">
          <a
            href="/auth/register"
            className="flex items-center gap-3 rounded-full bg-gradient-to-r from-green-700 to-green-500 px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-green-600/20 transition hover:-translate-y-1"
          >
            Start Free Trial
            <ArrowRight size={18}/>
          </a>

          <a
            href="#demo"
            className="flex items-center gap-2 text-sm font-bold text-slate-900 transition hover:text-green-600"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-green-600 text-green-700">
              <Play size={15} fill="currentColor"/>
            </span>
            Watch Demo
          </a>
        </div>

        <p className="mt-5 text-[11px] font-medium text-slate-600">
          🛡️ No Credit Card Required &nbsp; · &nbsp; Setup in 2 Minutes
        </p>
      </div>

      {/* RIGHT ILLUSTRATION */}
      <div className="relative mx-auto h-[460px] w-full max-w-[590px] sm:h-[530px]">

        {/* Background */}
        <div className="absolute inset-3 rounded-[48%] bg-gradient-to-br from-emerald-100 via-green-100 to-emerald-200" />

        <div className="absolute -left-8 bottom-0 h-40 w-40 rounded-full bg-green-200/60 blur-2xl"/>
        <div className="absolute right-10 top-0 h-32 w-32 rounded-full bg-white/70 blur-2xl"/>

        {/* Store */}
        <ShopIllustration />

        {/* Text */}
        <div className="absolute right-[25%] top-8 z-20 hidden -rotate-6 text-center md:block">
          <p className="text-lg font-extrabold italic text-emerald-900">
            Apna Karobar
            <br/>
            Ab Aur Bhi Aasaan!
          </p>
          <div className="mx-auto mt-2 h-1 w-20 rotate-[-8deg] rounded-full bg-green-600"/>
        </div>

        {/* Social icons */}
        <div className="absolute left-[43%] top-[26%] z-30 flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-yellow-400 via-pink-500 to-purple-600 text-white shadow-lg">
          <Instagram size={27}/>
        </div>

        <div className="absolute right-[24%] top-[31%] z-30 flex h-11 w-11 items-center justify-center rounded-xl bg-green-500 text-white shadow-lg">
          <Whatsapp size={26}/>
        </div>

        {/* Person */}
        <PersonIllustration />

        {/* Dashboard */}
        <DashboardPreview />

      </div>
    </section>
  );
}
