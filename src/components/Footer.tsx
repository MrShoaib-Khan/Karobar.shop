"use client"
import Link from "next/link";
import {
  FaFacebookF,
  FaInstagram,
  FaLinkedinIn,
  FaXTwitter,
  FaStore,
  FaEnvelope,
  FaPhone,
  FaArrowUp,
} from "react-icons/fa6";
import { FaMapMarkerAlt } from "react-icons/fa";
import { useEffect, useState } from "react";

const footerLinks = {
  Product: [
    { name: "Features", href: "#features" },
    { name: "Dashboard", href: "#dashboard" },
    { name: "Testimonials", href: "#testimonials" },
  ],
  Company: [
    { name: "About Us", href: "/about" },
    { name: "Contact", href: "/contact" },
    { name: "Pricing", href: "/pricing" },
  ],
  Resources: [
    { name: "Help Center", href: "/help" },
    { name: "Privacy Policy", href: "/privacy" },
    { name: "Terms & Conditions", href: "/terms" },
  ],
};

const socialLinks = [
  { icon: FaFacebookF, href: "#", label: "Facebook" },
  { icon: FaInstagram, href: "#", label: "Instagram" },
  { icon: FaLinkedinIn, href: "#", label: "LinkedIn" },
  { icon: FaXTwitter, href: "#", label: "X" },
];

export default function Footer() {
  const [year, setYear] = useState<number | null>(null);

  useEffect(() => {
    const currentYear = new Date().getFullYear();
    setYear(currentYear);
  }, []);
  return (
    <footer className="border-t border-slate-200 bg-white px-5 pb-8 pt-16 sm:px-8 lg:px-16">
      <div className="mx-auto max-w-7xl">

        <div className="grid gap-12 border-b border-slate-200 pb-12 md:grid-cols-2 lg:grid-cols-5">

          {/* Brand */}
          <div className="lg:col-span-2">
            <Link href="/" className="inline-flex items-center gap-2">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <FaStore size={21} />
              </div>

              <span className="text-2xl font-extrabold text-slate-900">
                Karobar<span className="text-emerald-600">.shop</span>
              </span>
            </Link>

            <p className="mt-5 max-w-sm text-sm leading-7 text-slate-500">
              Your business, simplified. Manage products, orders, customers,
              and grow your online business with Karobar.shop.
            </p>

            {/* Social Icons */}
            <div className="mt-6 flex gap-3">
              {socialLinks.map(({ icon: Icon, href, label }) => (
                <a
                  key={label}
                  href={href}
                  aria-label={label}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600 transition hover:bg-emerald-600 hover:text-white"
                >
                  <Icon size={17} />
                </a>
              ))}
            </div>
          </div>

          {/* Footer Links */}
          {Object.entries(footerLinks).map(([title, links]) => (
            <div key={title}>
              <h3 className="mb-5 font-bold text-slate-900">
                {title}
              </h3>

              <ul className="space-y-4">
                {links.map((link) => (
                  <li key={link.name}>
                    <Link
                      href={link.href}
                      className="text-sm text-slate-500 transition hover:text-emerald-600"
                    >
                      {link.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Contact Information */}
        <div className="flex flex-col gap-4 border-b border-slate-200 py-7 text-sm text-slate-500 sm:flex-row sm:flex-wrap sm:justify-between">

          <div className="flex items-center gap-2">
            <FaEnvelope className="text-emerald-600" />
            <span>hello@karobar.shop</span>
          </div>

          <div className="flex items-center gap-2">
            <FaPhone className="text-emerald-600" />
            <span>Contact our team</span>
          </div>

          <div className="flex items-center gap-2">
            <FaMapMarkerAlt className="text-emerald-600" />
            <span>Pakistan</span>
          </div>
        </div>

        {/* Copyright */}
        <div className="flex flex-col items-center justify-between gap-4 pt-7 sm:flex-row">
          <p className="text-center text-sm text-slate-500">
            © {year ?? "2027"} Karobar.shop. All rights reserved.
          </p>

          <Link
            href="#top"
            className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-600 transition hover:text-emerald-700"
          >
            Back to top
            <FaArrowUp size={14} />
          </Link>
        </div>
      </div>
    </footer>
  );
}
