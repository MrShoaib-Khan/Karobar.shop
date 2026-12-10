import type { Metadata } from "next";
import Link from "next/link";

import { LegalPage, type LegalSection } from "@/components/landing/LegalPage";
import { SITE } from "@/components/landing/site";

export const metadata: Metadata = {
  title: "Terms of service · Karobar.shop",
  description: "The rules for using Karobar.shop: accounts, beta and pricing, the AI assistant, couriers, payments and customer data.",
  alternates: { canonical: "/terms" },
};

const SECTIONS: LegalSection[] = [
  {
    id: "agreement",
    title: "Using Karobar.shop",
    body: (
      <p>
        By creating an account you agree to these terms and to our <Link href="/privacy">privacy policy</Link>. You must be 18 or older and allowed to run the business you sign up. Keep your password and login codes to yourself — you are responsible for what happens in your account.
      </p>
    ),
  },
  {
    id: "beta",
    title: "Beta and pricing",
    body: (
      <>
        <p>
          Karobar.shop is in beta. During the beta it is free for invited sellers. There is no public price list: after the beta we agree a plan with each business (for example a monthly fee, a small commission or a per-order fee), in writing, before anything is charged.
        </p>
        <p>
          We will give at least 30 days&apos; notice before your free period ends or your plan changes. Invoices are monthly. If you don&apos;t agree to a plan, you can stop using Karobar.shop and export your data.
        </p>
      </>
    ),
  },
  {
    id: "your-shop",
    title: "Your shop is your business",
    body: (
      <ul>
        <li>You are the seller. You are responsible for your products, prices, descriptions, delivery, refunds and for following Pakistani law, including consumer protection and tax rules.</li>
        <li>Don&apos;t sell anything illegal or anything Meta&apos;s commerce policies forbid (for example weapons, drugs, counterfeit goods).</li>
        <li>Prices and stock you enter are what the AI assistant and your customers see — keep them up to date.</li>
      </ul>
    ),
  },
  {
    id: "ai",
    title: "The AI assistant",
    body: (
      <ul>
        <li>The assistant replies to your customers in your shop&apos;s name. It only quotes prices and stock from your catalogue, but like any AI it can misunderstand a message. Check new orders before you confirm them.</li>
        <li>It hands a chat to you when a customer asks for a person, complains, or it isn&apos;t sure. You can switch it off for any channel at any time.</li>
        <li>You are responsible for the messages sent in your name, including the ones you send yourself.</li>
      </ul>
    ),
  },
  {
    id: "channels",
    title: "WhatsApp and Instagram",
    body: (
      <p>
        Connecting WhatsApp or Instagram means you also follow Meta&apos;s terms, the WhatsApp Business Policy and Meta&apos;s commerce policies — for example, outside 24 hours after a customer&apos;s last message, WhatsApp only allows approved template messages. Meta decides on business verification and can limit or suspend an account; we can&apos;t override that.
      </p>
    ),
  },
  {
    id: "couriers-payments",
    title: "Couriers and payments",
    body: (
      <ul>
        <li>We compare courier rates and can book parcels for you. The delivery contract is between you and the courier, and couriers pay COD money according to their own payout cycles. Karobar.shop tracks those payments for you but does not hold your money.</li>
        <li>The shipping price you see before booking is the price you pay; it may include a small Karobar.shop fee agreed in your plan.</li>
        <li>Payments through JazzCash, EasyPaisa, banks or cards are handled by those providers under their own terms. Refunds are your decision and your responsibility.</li>
      </ul>
    ),
  },
  {
    id: "customer-data",
    title: "Your customers' data",
    body: (
      <p>
        You decide how your customers&apos; data is used; we store and process it for you. Use it only to serve your customers (orders, delivery, support), don&apos;t send spam, and when a customer asks you to delete their data, use “Delete customer data” on their customer page. See the <Link href="/privacy">privacy policy</Link>.
      </p>
    ),
  },
  {
    id: "fair-use",
    title: "Fair use",
    body: (
      <ul>
        <li>No spam, fraud, harassment or fake orders.</li>
        <li>No attempts to break, overload, scrape or reverse-engineer the service, or to get into another seller&apos;s data.</li>
        <li>We may suspend an account that breaks these rules or puts customers or other sellers at risk. Where we can, we will warn you first.</li>
      </ul>
    ),
  },
  {
    id: "service",
    title: "Availability and liability",
    body: (
      <>
        <p>
          We work hard to keep Karobar.shop running and your data backed up, but during the beta the service is provided “as is”, without a guarantee that it will always be available or error-free.
        </p>
        <p>
          As far as the law allows, we are not responsible for indirect losses such as lost sales or profit, and our total liability is limited to the fees you paid us in the three months before the claim.
        </p>
      </>
    ),
  },
  {
    id: "ending",
    title: "Closing your account",
    body: (
      <p>
        You can stop at any time: export your products and orders, then request account deletion in Settings. We delete or anonymise your data within 30 days, except records the law requires us to keep.
      </p>
    ),
  },
  {
    id: "law",
    title: "Law, changes and contact",
    body: (
      <p>
        These terms are governed by the laws of Pakistan, and the courts of <b>[Draft: city to be confirmed]</b> decide disputes. If we change these terms in a way that matters, we&apos;ll tell you in the app at least 30 days before. Questions: <a href={`mailto:${SITE.email}`}>{SITE.email}</a> or our <Link href="/contact">contact form</Link>.
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of service"
      updated="10 December 2026"
      intro={<p>The rules for using Karobar.shop, in plain language. If anything is unclear, ask us — we&apos;d rather explain than surprise you.</p>}
      sections={SECTIONS}
    />
  );
}
