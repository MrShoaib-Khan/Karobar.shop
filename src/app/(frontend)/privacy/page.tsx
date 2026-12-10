import type { Metadata } from "next";
import Link from "next/link";

import { LegalPage, type LegalSection } from "@/components/landing/LegalPage";
import { SITE } from "@/components/landing/site";

export const metadata: Metadata = {
  title: "Privacy policy · Karobar.shop",
  description: "How Karobar.shop collects, uses, stores and deletes the data of sellers and their customers.",
  alternates: { canonical: "/privacy" },
};

const mail = <a href={`mailto:${SITE.email}`}>{SITE.email}</a>;

const SECTIONS: LegalSection[] = [
  {
    id: "who",
    title: "Who we are and whose data this covers",
    body: (
      <>
        <p>
          Karobar.shop (“we”) is software that helps small businesses in Pakistan sell online. Two groups of people are involved:
        </p>
        <ul>
          <li>
            <b>Sellers</b> — the businesses that sign up and use Karobar.shop. For seller accounts, we decide how the data is used.
          </li>
          <li>
            <b>Customers</b> — the people who buy from a seller, chat with them on WhatsApp or Instagram, pay, or track a parcel. Each seller decides how their customers&apos; data is used; we store and process it for the seller, on their instructions.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "collect",
    title: "What we collect",
    body: (
      <>
        <p>
          <b>From sellers:</b> your name, business name, phone number, email, password (stored only as a one-way hash), business address, city, logo, operating hours, products and settings, and — when you connect them — your WhatsApp Business and Instagram accounts (their access tokens are stored encrypted).
        </p>
        <p>
          <b>About customers (on behalf of the seller):</b> name, phone number, delivery address, the messages they send on WhatsApp or Instagram (including photos, voice notes and location pins), orders, payment screenshots and references, return requests and photos, and a delivery risk score based on refused or returned parcels.
        </p>
        <p>
          <b>Automatically:</b> IP address and browser type (to stop abuse and for security logs), and two kinds of cookies — a login cookie for sellers, and a short-lived cookie on the tracking page after a customer verifies their phone. We don&apos;t use advertising or tracking cookies.
        </p>
      </>
    ),
  },
  {
    id: "use",
    title: "How we use it",
    body: (
      <ul>
        <li>To run the service: show orders and chats, let the AI assistant reply and book orders, compare and book couriers, create payment and tracking links, and send login codes by SMS.</li>
        <li>To protect sellers and customers: rate limits, fraud and fake-order warnings, and security logs.</li>
        <li>To support you when you ask for help, and to bill sellers after the beta.</li>
        <li>To improve Karobar.shop using statistics that don&apos;t identify anyone.</li>
      </ul>
    ),
  },
  {
    id: "ai",
    title: "The AI assistant",
    body: (
      <p>
        To write a reply, the customer&apos;s message, the conversation so far and the seller&apos;s product details are sent to our AI provider (OpenAI or Google Gemini, through their business APIs). Under those API terms the content is not used to train their models by default. The assistant only quotes prices and stock from the seller&apos;s own catalogue. Sellers can switch the assistant off for any channel at any time.
      </p>
    ),
  },
  {
    id: "share",
    title: "Who we share it with",
    body: (
      <>
        <p>We never sell personal data. We share only what each service needs to do its job:</p>
        <ul>
          <li>
            <b>Meta</b> (WhatsApp and Instagram) — to receive and send messages.
          </li>
          <li>
            <b>Couriers</b> (TCS, Leopards, M&amp;P, PostEx) — name, phone, address, parcel details and COD amount, to deliver the parcel.
          </li>
          <li>
            <b>Payment providers</b> (JazzCash, EasyPaisa, banks, Stripe) — what&apos;s needed to take a payment or refund.
          </li>
          <li>
            <b>SMS and email providers</b> — to send login codes, tracking links and notifications.
          </li>
          <li>
            <b>The AI provider</b> — as described above.
          </li>
          <li>
            <b>Hosting</b> — Vercel (the app) and MongoDB Atlas (the database).
          </li>
        </ul>
        <p>We may also share data when Pakistani law requires it, for example a valid order from a court or regulator.</p>
      </>
    ),
  },
  {
    id: "location",
    title: "Where your data is stored",
    body: (
      <>
        <p>
          Our database runs on MongoDB Atlas, a managed cloud database. Atlas has no data centre inside Pakistan, so the data is hosted in the nearest available region — we plan to use AWS Mumbai (<code>ap-south-1</code>) or Bahrain (<code>me-south-1</code>). <b>[Draft: confirm the region before launch.]</b>
        </p>
        <p>
          Pakistan&apos;s data protection rules (including the Personal Data Protection Bill and PTA requirements) are still developing. If a rule comes into force that requires some data to stay in Pakistan, we will move that data and update this page.
        </p>
      </>
    ),
  },
  {
    id: "security",
    title: "How we protect it",
    body: (
      <ul>
        <li>All traffic uses HTTPS.</li>
        <li>The whole database is encrypted on disk by MongoDB Atlas. On top of that, customer phone numbers and address lines on customer records, refund account numbers and WhatsApp/Instagram access tokens are encrypted field by field (AES-256-GCM).</li>
        <li>Passwords and login codes are stored only as hashes; login codes expire after 5 minutes.</li>
        <li>Each seller can only see their own data. When our team opens a seller account to help, it is shown on screen and recorded in an activity log.</li>
        <li>Public pages and login are rate-limited to stop guessing and spam.</li>
      </ul>
    ),
  },
  {
    id: "retention",
    title: "How long we keep it",
    body: (
      <ul>
        <li>Seller data: while the account is open. After a seller asks to delete their account, we delete or anonymise it within 30 days.</li>
        <li>Order amounts, invoices and payment records: as long as Pakistani tax law requires, with customer details removed when they are no longer needed.</li>
        <li>Login codes: minutes. Rate-limit records: up to a day.</li>
      </ul>
    ),
  },
  {
    id: "rights",
    title: "Deleting and correcting data",
    body: (
      <>
        <p>
          <b>Sellers</b> can see and correct their data in Settings, export products and orders to CSV, and request account deletion in Settings → Account.
        </p>
        <p>
          <b>Customers</b> should ask the seller they bought from. The seller can delete a customer&apos;s data in one step: their name, phone number, addresses, notes and chat messages are removed from the customer record, their orders, parcels and payments. Order amounts and statuses stay, without the name, so the seller&apos;s accounts still add up. If a seller doesn&apos;t respond, email us at {mail} and we will help.
        </p>
      </>
    ),
  },
  {
    id: "children",
    title: "Children",
    body: <p>Seller accounts are for people aged 18 or over. We don&apos;t knowingly collect data from children.</p>,
  },
  {
    id: "changes",
    title: "Changes and contact",
    body: (
      <p>
        If we change this policy in a way that matters, we&apos;ll tell sellers in the app before it takes effect. Questions or requests: {mail}, or use our <Link href="/contact">contact form</Link>.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      updated="10 December 2026"
      intro={<p>We keep this short and in plain language: what we collect, why, who sees it, where it is stored, and how a seller or a customer can have it deleted.</p>}
      sections={SECTIONS}
    />
  );
}
