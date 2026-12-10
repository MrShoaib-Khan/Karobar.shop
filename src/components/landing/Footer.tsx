import Link from "next/link";

import { BrandMark } from "./BrandMark";
import { SITE } from "./site";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "Features", href: "/#features" },
      { label: "How it works", href: "/#how-it-works" },
      { label: "Pricing", href: "/#pricing" },
      { label: "FAQ", href: "/#faq" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Sign up", href: "/auth/register" },
      { label: "Log in", href: "/auth/login" },
      { label: "Contact", href: "/contact" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy policy", href: "/privacy" },
      { label: "Terms of service", href: "/terms" },
    ],
  },
];

export default function Footer() {
  return (
    <footer className="bg-sidebar-dark text-emerald-50/80">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_2fr]">
        <div>
          <BrandMark dark />
          <p className="mt-3 max-w-xs text-sm leading-relaxed">{SITE.tagline} Products, chats, orders, couriers and payments for Pakistani online sellers.</p>
          <a href={`mailto:${SITE.email}`} className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-white hover:text-emerald-300">
            {SITE.email}
          </a>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-8 sm:grid-cols-3">
          {COLUMNS.map((col) => (
            <div key={col.title}>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-300/80">{col.title}</p>
              <ul className="mt-3 space-y-1">
                {col.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="inline-flex min-h-10 items-center text-sm hover:text-white">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-6xl px-4 py-5 text-xs text-emerald-100/60 sm:px-6">© Karobar.shop · Made in Pakistan for Pakistani sellers</p>
      </div>
    </footer>
  );
}
