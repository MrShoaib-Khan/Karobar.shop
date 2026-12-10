import Link from "next/link";

import { buttonClasses } from "@/components/ui/Button";

import { BrandMark } from "./BrandMark";
import { MobileMenu } from "./MobileMenu";
import { NAV_LINKS } from "./site";

/** Sticky top bar for the public pages. Server component; only the phone menu is interactive. */
export default function Navbar() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/90 backdrop-blur-md supports-[backdrop-filter]:bg-white/75">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <BrandMark />
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Link href="/auth/login" className="hidden h-11 items-center rounded-xl px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 sm:inline-flex">
            Log in
          </Link>
          <Link href="/auth/register" className={buttonClasses("primary", "md")}>
            Sign up free
          </Link>
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}
