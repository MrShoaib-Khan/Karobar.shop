
"use client";

import Link from "next/link";
import { useActiveSection } from "@/hooks/useActiveSection";
import { Globe, ChevronDown, ArrowRight } from "lucide-react";

const navLinks = [
  { name: "Home", href: "#home", id: "home" },
  { name: "Features", href: "#features", id: "features" },
  { name: "Pricing", href: "#pricing", id: "pricing" },
  { name: "About", href: "#about", id: "about" },
  { name: "FAQs", href: "#faqs", id: "faqs" },
  { name: "Contact", href: "#contact", id: "contact" },
];

export default function Navbar() {
  const activeSection = useActiveSection();

  return (
    <header className="sticky top-0 z-50 w-full border-b border-slate-100 bg-white/95 backdrop-blur-xl">
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-5 sm:px-8">

        {/* Logo */}
        <Link href="#home" className="flex shrink-0 items-center gap-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-green-600 text-white shadow-md shadow-green-200">
            <span className="text-2xl font-black">K</span>
          </div>

          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-950">
              Karobar.<span className="text-green-600">shop</span>
            </h1>
            <p className="text-xs text-slate-500">
              Sell · Manage · Grow
            </p>
          </div>
        </Link>

        {/* Navigation */}
        <nav className="hidden items-center gap-8 lg:flex">
          {navLinks.map((link) => {
            const isActive = activeSection === link.id;

            return (
              <a
                key={link.id}
                href={link.href}
                aria-current={isActive ? "location" : undefined}
                className={`relative py-2 text-sm font-semibold transition-colors duration-200 ${
                  isActive
                    ? "text-green-600"
                    : "text-slate-800 hover:text-green-600"
                }`}
              >
                {link.name}

                <span
                  className={`absolute -bottom-1 left-0 h-0.5 rounded-full bg-green-600 transition-all duration-300 ${
                    isActive ? "w-full" : "w-0"
                  }`}
                />
              </a>
            );
          })}
        </nav>

        {/* Right Actions */}
        <div className="hidden items-center gap-4 sm:flex">
          <button className="flex items-center gap-1 text-sm font-semibold text-slate-800">
            <Globe size={17} />
            PK
            <ChevronDown size={14} />
          </button>

          <Link
            href="/auth/login"
            className="rounded-full border border-green-600 px-6 py-3 text-sm font-semibold text-green-700 transition hover:bg-green-50"
          >
            Login
          </Link>

          <Link
            href="/auth/register"
            className="flex items-center gap-2 rounded-full bg-green-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-green-200 transition hover:bg-green-700"
          >
            Get Started Free
            <ArrowRight size={17} />
          </Link>
        </div>

      </div>
    </header>
  );
}
