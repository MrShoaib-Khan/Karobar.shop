
import {
  ShoppingCart,
  CheckCircle2,
} from "lucide-react";
import { FaInstagram } from "react-icons/fa";
import { FaWhatsapp } from "react-icons/fa6";

export default function StoreIllustration() {
  return (
    <div className="relative mx-auto mt-5 h-[330px] w-full max-w-[370px]">
      <div className="absolute bottom-5 left-3 right-3 h-14 rounded-[50%] bg-white/60" />

      {/* Store building */}
      <div className="absolute bottom-12 left-8 h-[185px] w-[230px] rounded-t-xl border-[5px] border-green-700 bg-white shadow-xl">
        <div className="absolute -top-8 left-[-5px] right-[-5px] h-12 rounded-t-lg border-4 border-green-700 bg-green-500" />

        <div className="absolute -top-7 left-0 right-0 flex h-11">
          {Array.from({ length: 7 }).map((_, i) => (
            <div
              key={i}
              className={`flex-1 border-r border-green-800/40 ${
                i % 2 === 0 ? "bg-green-600" : "bg-white"
              }`}
            />
          ))}
        </div>

        <div className="absolute left-5 top-16 h-[93px] w-[65px] rounded-t-lg border-4 border-green-800 bg-cyan-100">
          <div className="absolute left-1/2 h-full w-1 -translate-x-1/2 bg-green-800" />
          <div className="absolute top-1/2 h-1 w-full bg-green-800" />
        </div>

        <div className="absolute right-5 top-16 h-[93px] w-[65px] rounded-t-lg border-4 border-green-800 bg-cyan-100">
          <div className="absolute left-1/2 h-full w-1 -translate-x-1/2 bg-green-800" />
          <div className="absolute top-1/2 h-1 w-full bg-green-800" />
        </div>

        <div className="absolute bottom-[-4px] left-1/2 h-[95px] w-[53px] -translate-x-1/2 rounded-t-lg border-4 border-green-800 bg-green-600" />
      </div>

      {/* Shopping bags */}
      <div className="absolute bottom-5 left-1 z-10 flex items-end gap-2">
        <div className="h-[65px] w-[65px] rotate-[-7deg] rounded-lg bg-amber-500 shadow-lg" />
        <div className="h-[52px] w-[47px] rounded-lg bg-green-600 shadow-lg" />
      </div>

      {/* Phone */}
      <div className="absolute bottom-7 right-3 z-20 flex h-[145px] w-[80px] rotate-[10deg] items-center justify-center rounded-2xl border-[6px] border-slate-700 bg-green-50 shadow-xl">
        <ShoppingCart className="text-green-700" size={39} />
      </div>

      <FaInstagram className="absolute right-5 top-4 z-20 rounded-2xl bg-pink-500 p-2 text-white" size={48} />

      <FaWhatsapp className="absolute right-[-8px] top-16 z-20 rounded-full bg-green-500 p-2 text-white" size={48} />

      <CheckCircle2 className="absolute left-3 top-3 text-green-500/60" size={36} />
    </div>
  );
}
