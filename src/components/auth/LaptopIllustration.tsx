
import {
  ShoppingCart,
  TrendingUp,
  Package,
  ShoppingBag,
  Check,
} from "lucide-react";

export default function LaptopIllustration() {
  return (
    <div className="relative mx-auto mt-8 h-[330px] w-full max-w-[380px]">
      <div className="absolute bottom-4 left-2 right-2 h-14 rounded-[50%] bg-white/60" />

      <TrendingUp
        className="absolute right-7 top-0 z-20 text-green-600"
        size={65}
        strokeWidth={3}
      />

      {/* Laptop screen */}
      <div className="absolute bottom-[65px] left-8 z-10 flex h-[190px] w-[265px] rotate-[9deg] items-center justify-center rounded-[20px] border-[10px] border-slate-500 bg-gradient-to-br from-blue-50 to-green-50 shadow-2xl">
        <ShoppingCart size={75} className="text-green-700" />
      </div>

      {/* Keyboard */}
      <div className="absolute bottom-[43px] left-2 z-20 h-7 w-[330px] -skew-x-[30deg] rounded-b-2xl border-b-[5px] border-slate-500 bg-slate-300 shadow-xl" />

      {/* Shop canopy */}
      <div className="absolute bottom-[215px] left-[50px] z-30 flex h-[39px] w-[225px] rotate-[9deg] overflow-hidden rounded-t-xl border-b-4 border-green-800 shadow-lg">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className={`flex-1 ${i % 2 === 0 ? "bg-green-600" : "bg-white"}`}
          />
        ))}
      </div>

      <div className="absolute bottom-[140px] right-1 z-30 flex h-16 w-16 rotate-12 items-center justify-center rounded-lg bg-amber-200 shadow-lg">
        <Package size={38} className="text-amber-700" />
      </div>

      <div className="absolute bottom-[140px] left-0 z-30 flex h-12 w-12 items-center justify-center rounded-lg bg-green-600 text-white shadow-lg">
        <ShoppingBag size={28} />
      </div>

      <div className="absolute bottom-[90px] right-8 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-green-500 text-white shadow-xl">
        <Check size={36} strokeWidth={4} />
      </div>
    </div>
  );
}
