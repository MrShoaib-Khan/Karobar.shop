/** Public-site constants (landing, legal pages, metadata, sitemap). Server and client safe. */

/** Canonical origin for links, sitemap and Open Graph. `NEXT_PUBLIC_APP_URL` / `APP_URL`, else the production domain. */
export function siteUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL?.trim() || process.env.APP_URL?.trim();
  return (fromEnv || "https://karobar.shop").replace(/\/+$/, "");
}

export const SITE = {
  name: "Karobar.shop",
  tagline: "Apna business, ab smart tareeqay se!",
  taglineUrdu: "اپنا بزنس، اب سمارٹ طریقے سے!",
  description:
    "Karobar.shop helps Pakistani online sellers run their business from one place: products and stock, WhatsApp and Instagram chats, an AI assistant that books orders in Urdu, English or Roman Urdu, the cheapest courier with COD, and JazzCash, EasyPaisa and bank payments.",
  email: "hello@karobar.shop",
  themeColor: "#059669",
} as const;

/** Founders' WhatsApp in E.164 without "+" (`NEXT_PUBLIC_CONTACT_WHATSAPP`), or null to hide WhatsApp buttons. */
export function contactWhatsApp(): string | null {
  const raw = process.env.NEXT_PUBLIC_CONTACT_WHATSAPP?.replace(/[^\d]/g, "");
  return raw && raw.length >= 10 ? raw : null;
}

export function whatsAppLink(text = "Assalam o alaikum! I'd like to know more about Karobar.shop."): string | null {
  const number = contactWhatsApp();
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : null;
}

export const NAV_LINKS = [
  { label: "Features", href: "/#features" },
  { label: "How it works", href: "/#how-it-works" },
  { label: "Pricing", href: "/#pricing" },
  { label: "FAQ", href: "/#faq" },
] as const;
