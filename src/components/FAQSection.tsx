
"use client";

import { useState } from "react";
import { Plus, Minus, MessageCircle } from "lucide-react";

const faqs = [
  {
    question: "What is Karobar.shop?",
    answer:
      "Karobar.shop is an all-in-one business platform that helps you manage your online store, products, orders, customers and social media integrations from one place.",
  },
  {
    question: "Do I need technical knowledge to use Karobar.shop?",
    answer:
      "No! Karobar.shop is designed for everyone. You can create and manage your online business without any coding or technical experience.",
  },
  {
    question: "Can I connect my WhatsApp and Instagram?",
    answer:
      "Yes! You can connect your WhatsApp Business and Instagram accounts to manage customer conversations and make your business easier to operate.",
  },
  {
    question: "How does the AI Agent work?",
    answer:
      "Our AI Agent helps automate customer replies, answer common questions and assist with order-related conversations, saving you valuable time.",
  },
  {
    question: "Can I manage my products and stock?",
    answer:
      "Absolutely! You can add products, update prices, manage stock quantities and organize your product catalog from one dashboard.",
  },
  {
    question: "Can I upgrade my plan later?",
    answer:
      "Yes! You can upgrade your subscription whenever your business grows and you need more advanced features.",
  },
  {
    question: "Is there a free plan?",
    answer:
      "Yes! You can get started with our free plan and explore the essential features before upgrading.",
  },
];

export default function FAQSection() {
  const [activeIndex, setActiveIndex] = useState<number | null>(0);

  return (
    <section id="faqs" className="bg-slate-50/70 py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid items-start gap-14 lg:grid-cols-[0.8fr_1.2fr]">
          <div className="lg:sticky lg:top-28">
            <span className="inline-flex items-center gap-2 rounded-full border border-green-100 bg-green-50 px-4 py-2 text-sm font-semibold text-green-700">
              <MessageCircle size={15} />
              Frequently Asked Questions
            </span>

            <h2 className="mt-6 text-4xl font-extrabold leading-tight tracking-tight text-slate-950 sm:text-5xl">
              Got questions?
              <br />
              <span className="text-green-600">We&apos;ve got answers.</span>
            </h2>

            <p className="mt-5 max-w-md leading-7 text-slate-600">
              Everything you need to know about Karobar.shop and how it
              helps you manage and grow your business.
            </p>

            <div className="mt-9 rounded-2xl border border-green-100 bg-white p-6 shadow-sm">
              <h3 className="text-lg font-bold text-slate-900">
                Still have questions?
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Our team is ready to help you get started.
              </p>

              <a
                href="#contact"
                className="mt-5 inline-flex items-center gap-2 font-bold text-green-700 transition hover:gap-3"
              >
                Contact our team
                <MessageCircle size={17} />
              </a>
            </div>
          </div>

          <div className="space-y-4">
            {faqs.map((faq, index) => {
              const isOpen = activeIndex === index;

              return (
                <div
                  key={faq.question}
                  className={`overflow-hidden rounded-2xl border bg-white transition-all duration-300 ${
                    isOpen
                      ? "border-green-300 shadow-md shadow-green-50"
                      : "border-slate-200 hover:border-green-200"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setActiveIndex(isOpen ? null : index)
                    }
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-5 px-6 py-5 text-left sm:px-7"
                  >
                    <span
                      className={`text-base font-bold sm:text-lg ${
                        isOpen ? "text-green-700" : "text-slate-900"
                      }`}
                    >
                      {faq.question}
                    </span>

                    <span
                      className={`flex h-9 w-9 cursor-pointer shrink-0 items-center justify-center rounded-full transition ${
                        isOpen
                          ? "bg-green-600 text-white"
                          : "bg-green-50 text-green-700"
                      }`}
                    >
                      {isOpen ? <Minus size={18} /> : <Plus size={18} />}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="px-6 pb-6 sm:px-7 transform transition-all duration-300">
                      <div className="border-t border-slate-100 pt-4">
                        <p className="text-sm leading-7 text-slate-600 sm:text-base">
                          {faq.answer}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
