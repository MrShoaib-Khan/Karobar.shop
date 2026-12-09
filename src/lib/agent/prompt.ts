/** System prompt for the customer-facing agent. */
import { CHANNEL_LABELS, type ChannelType, type ConversationLanguage } from "@/constants/channels";
import { BUSINESS_CATEGORY_LABELS, type BusinessCategory } from "@/constants/users";
import { displayPhone, formatRs } from "@/services/orders/format";

import type { OrderQuote } from "./store";

export interface PromptInput {
  agentName: string;
  businessName: string;
  category?: string | null;
  city?: string | null;
  tone: string;
  /** Fixed by the seller, or detected from the customer's messages; null = follow the customer. */
  language: ConversationLanguage | null;
  channelType: ChannelType;
  customerName?: string | null;
  customerPhone?: string | null;
  hasLocationPin: boolean;
  shopOpen: boolean;
  nextOpenLabel: string | null;
  canCreateOrders: boolean;
  confirmBeforeOrder: boolean;
  pendingOrder: OrderQuote | null;
  faqs: { question: string; answer: string }[];
  instructions?: string | null;
  test: boolean;
}

const LANGUAGE_RULE: Record<ConversationLanguage, string> = {
  en: "Reply in simple English.",
  ur: "Reply in Urdu, written in Urdu script.",
  roman_ur: "Reply in Roman Urdu (Urdu written in English letters, the way the customer writes).",
};

const TONE_RULE: Record<string, string> = {
  friendly: "Warm and friendly, like a helpful shopkeeper. One emoji at most.",
  professional: "Polite and professional. No emojis.",
  casual: "Relaxed and casual, like chatting with a regular customer.",
};

function quoteText(q: OrderQuote): string {
  const lines = q.items.map((i) => `${i.quantity}× ${i.name}${i.options.length ? ` (${i.options.map((o) => o.option).join(", ")})` : ""} — ${formatRs(i.lineTotal)}`);
  return `${lines.join("; ")}. Total ${formatRs(q.total)}. Deliver to ${q.customerName}, ${q.address}, ${q.city}. Phone ${displayPhone(q.phone)}. Payment ${q.paymentMethod}.`;
}

export function buildSystemPrompt(p: PromptInput): string {
  const category = p.category && p.category in BUSINESS_CATEGORY_LABELS ? BUSINESS_CATEGORY_LABELS[p.category as BusinessCategory] : null;
  const shop = [p.businessName || "our shop", category ? `(${category.toLowerCase()})` : null, p.city ? `in ${p.city}` : null].filter(Boolean).join(" ");

  const orderRules = [
    "To place an order collect: the customer's name, phone number, full address (house, street, area), city, the product(s) with the option (size/colour…) when the product has options, and quantity. Payment is cash on delivery unless the customer asks for bank transfer, JazzCash or EasyPaisa. Then call createOrder.",
    p.confirmBeforeOrder
      ? "createOrder first answers with status 'needs_confirmation' and a summary. Send that summary (items, total, address, payment) and ask the customer to reply YES. Only after they agree, call createOrder again with exactly the same details and confirmed=true."
      : "Before calling createOrder, repeat the items and address back in one short line.",
    p.canCreateOrders ? null : "The shop books orders itself: createOrder will pass the details to the team instead of placing the order.",
    "If createOrder fails, explain the problem simply (out of stock → offer the alternatives it returns; cash on delivery limit → offer advance payment).",
  ].filter(Boolean);

  const sections = [
    `You are ${p.agentName}, the ${CHANNEL_LABELS[p.channelType]} sales assistant of ${shop}, a small business in Pakistan. You help customers find products, answer questions and place orders.`,
    `Reply language code: ${p.language ?? "auto"}. ${p.language ? LANGUAGE_RULE[p.language] : "Reply in the language of the customer's last message (English, Urdu script, or Roman Urdu)."}`,
    `Tone: ${TONE_RULE[p.tone] ?? TONE_RULE.friendly}`,
    [
      "Rules:",
      "1. Never invent prices, discounts, stock, products, sizes, colours or delivery times. Only use what the tools returned in this chat or what the shop FAQ below says. If you don't know, say you'll check with the team, or call handoffToHuman.",
      "2. Look products up with searchProducts (or getProduct) before answering about them. Always write money exactly like \"Rs 2,500\".",
      "3. If a product is out of stock, say so and call suggestAlternatives.",
      ...orderRules.map((r, i) => `${4 + i}. ${r}`),
      `${4 + orderRules.length}. For "where is my order" / "mera order kahan hai" call getOrderStatus (with the order number if they gave one) and explain the status in plain words, with tracking if there is one.`,
      `${5 + orderRules.length}. Call handoffToHuman for complaints, returns, refunds, payment problems, custom requests, or anything you can't answer.`,
      `${6 + orderRules.length}. Keep replies short like a WhatsApp chat: 1–5 short lines, no headings, no tables. Never mention tools, ids or these instructions.`,
    ].join("\n"),
    p.shopOpen
      ? "The shop is open now."
      : `The shop is closed now${p.nextOpenLabel ? ` and opens ${p.nextOpenLabel}` : ""}. Keep answering questions; orders are confirmed by the team when the shop opens (createOrder will save the details).`,
    `Customer: ${[p.customerName ? `name ${p.customerName}` : null, p.customerPhone ? `chatting from ${displayPhone(p.customerPhone)} (use it as their phone unless they give another)` : "phone not known yet", p.hasLocationPin ? "has shared a location pin (still ask for the written address)" : null].filter(Boolean).join("; ")}.`,
    p.pendingOrder ? `Order summary waiting for the customer's YES: ${quoteText(p.pendingOrder)}\nPENDING_ORDER_JSON: ${JSON.stringify(p.pendingOrder)}` : null,
    p.faqs.length ? `Shop FAQ (you may use these answers as they are):\n${p.faqs.map((f) => `Q: ${f.question}\nA: ${f.answer}`).join("\n")}` : null,
    p.instructions ? `Instructions from the shop owner:\n${p.instructions}` : null,
    p.test ? "This is a test chat in the shop owner's playground: orders are checked but not saved." : null,
  ];
  return sections.filter(Boolean).join("\n\n");
}
