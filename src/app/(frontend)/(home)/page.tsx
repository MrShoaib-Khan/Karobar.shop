import type { Metadata } from "next";

import BuiltFor from "@/components/landing/BuiltFor";
import DashboardPreview from "@/components/landing/DashboardPreview";
import FAQ from "@/components/landing/FAQ";
import Features from "@/components/landing/Features";
import FinalCTA from "@/components/landing/FinalCTA";
import Footer from "@/components/landing/Footer";
import Hero from "@/components/landing/Hero";
import HowItWorks from "@/components/landing/HowItWorks";
import Navbar from "@/components/landing/Navbar";
import Pricing from "@/components/landing/Pricing";
import { SITE, siteUrl } from "@/components/landing/site";

const title = `${SITE.name} — ${SITE.tagline}`;
const description =
  "Run your online shop from your phone: products and stock, WhatsApp and Instagram chats, an AI assistant that books orders in Urdu, English or Roman Urdu, the cheapest courier with COD, and JazzCash, EasyPaisa and bank payments. Free for beta sellers.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: "/" },
  keywords: ["online selling Pakistan", "WhatsApp orders", "Instagram shop", "COD courier", "TCS Leopards PostEx M&P", "JazzCash EasyPaisa", "AI chatbot Urdu"],
  openGraph: { type: "website", url: "/", siteName: SITE.name, title, description, locale: "en_PK" },
  twitter: { card: "summary_large_image", title, description },
};

/** Organization + product facts for search engines (a data block, not a script that runs). */
function JsonLd() {
  const data = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: SITE.name,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: siteUrl(),
    description,
    offers: { "@type": "Offer", price: "0", priceCurrency: "PKR", description: "Free for beta sellers; custom pricing after the beta" },
    publisher: { "@type": "Organization", name: SITE.name, email: SITE.email, url: siteUrl() },
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

export default function HomePage() {
  return (
    <>
      <Navbar />
      <main id="main" className="flex-1">
        <Hero />
        <BuiltFor />
        <Features />
        <HowItWorks />
        <DashboardPreview />
        <Pricing />
        <FAQ />
        <FinalCTA />
      </main>
      <Footer />
      <JsonLd />
    </>
  );
}
