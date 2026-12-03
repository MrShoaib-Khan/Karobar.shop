
import { ShoppingBag } from "lucide-react";

export default function BrandLogo() {
  return (
    <div className="flex items-center gap-4">
      <div className="flex h-[59px] w-[59px] items-center justify-center rounded-xl bg-gradient-to-br from-green-400 to-green-700 text-white shadow-md">
        <ShoppingBag size={38} />
      </div>

      <div>
        <h2 className="text-[28px] font-extrabold tracking-tight text-[#092a2c]">
          Karobar.shop
        </h2>
        <p className="text-sm text-slate-800">
          Sell · Manage · Grow
        </p>
      </div>
    </div>
  );
}
