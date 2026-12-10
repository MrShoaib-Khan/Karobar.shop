"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { NAV_LINKS } from "./site";

/** Phone-only menu button for the public header. */
export function MobileMenu() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="site-menu"
        aria-label={open ? "Close menu" : "Open menu"}
        className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100"
      >
        {open ? <X size={22} aria-hidden /> : <Menu size={22} aria-hidden />}
      </button>
      {open && (
        <nav id="site-menu" aria-label="Menu" className="animate-fade-in absolute inset-x-0 top-16 border-b border-slate-200 bg-white px-4 pb-4 pt-2 shadow-pop">
          <ul className="divide-y divide-slate-100">
            {NAV_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} onClick={close} className="flex h-12 items-center text-[15px] font-semibold text-slate-800">
                  {l.label}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/contact" onClick={close} className="flex h-12 items-center text-[15px] font-semibold text-slate-800">
                Contact
              </Link>
            </li>
          </ul>
          <Link href="/auth/login" onClick={close} className="mt-2 flex h-12 items-center justify-center rounded-xl border border-slate-200 text-[15px] font-semibold text-slate-800">
            Log in
          </Link>
        </nav>
      )}
    </div>
  );
}
