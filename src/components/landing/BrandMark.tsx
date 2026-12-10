import { ShoppingBag } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/cn";

/** The same mark as the dashboard sidebar: emerald bag tile + wordmark. */
export function BrandMark({ dark = false, className, href = "/" }: { dark?: boolean; className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("inline-flex min-h-11 shrink-0 items-center gap-2.5", className)} aria-label="Karobar.shop home">
      <span className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 text-white shadow-md shadow-emerald-600/20">
        <ShoppingBag size={21} strokeWidth={2.2} aria-hidden />
        <span className={cn("absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 bg-lime-300", dark ? "border-sidebar" : "border-white")} aria-hidden />
      </span>
      <span className={cn("text-lg font-extrabold tracking-tight", dark ? "text-white" : "text-slate-950")}>
        Karobar<span className={dark ? "text-emerald-400" : "text-emerald-600"}>.shop</span>
      </span>
    </Link>
  );
}
