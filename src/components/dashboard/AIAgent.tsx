
"use client";

import { useState } from "react";
import {
  Bot,
  Sparkles,
  MessageCircle,
  ShoppingBag,
  Truck,
  Clock,
  CheckCircle2,
  ArrowUpRight,
  Settings2,
  Zap,
  Send,
  Power,
  MoreHorizontal,
} from "lucide-react";

const activities = [
  {
    icon: MessageCircle,
    title: "Customer messages",
    description: "AI replied to a customer on WhatsApp",
    time: "2 min ago",
    color: "text-emerald-600 bg-emerald-50",
  },
  {
    icon: ShoppingBag,
    title: "Order assistance",
    description: "Helped a customer track their order",
    time: "12 min ago",
    color: "text-blue-600 bg-blue-50",
  },
  {
    icon: Truck,
    title: "Delivery update",
    description: "Sent an automatic delivery notification",
    time: "25 min ago",
    color: "text-purple-600 bg-purple-50",
  },
];

const quickActions = [
  { label: "Customer Replies", detail: "Auto-answer customer questions" },
  { label: "Order Tracking", detail: "Share order and delivery updates" },
  { label: "Product Suggestions", detail: "Recommend products to customers" },
];

export default function AIAgent() {
  const [enabled, setEnabled] = useState(true);
  const [features, setFeatures] = useState([true, true, false]);
  const [message, setMessage] = useState("");

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-lg shadow-emerald-200">
            <Bot size={23} />
          </div>

          <div>
            <h2 className="font-bold text-slate-900">Karobar AI Agent</h2>
            <p className="text-xs text-slate-500">
              Your smart business assistant
            </p>
          </div>
        </div>

        <button className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
          <MoreHorizontal size={21} />
        </button>
      </div>

      <div className="space-y-5 p-5">
        {/* Agent status */}
        <div className="rounded-xl bg-gradient-to-br from-emerald-600 via-emerald-600 to-teal-700 p-4 text-white">
          <div className="flex items-start justify-between">
            <div>
              <div className="mb-2 flex items-center gap-2">
                <span className="relative flex h-2.5 w-2.5">
                  <span
                    className={`absolute inline-flex h-full w-full rounded-full ${
                      enabled ? "animate-ping bg-emerald-200" : "bg-slate-300"
                    } opacity-75`}
                  />
                  <span
                    className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                      enabled ? "bg-white" : "bg-slate-300"
                    }`}
                  />
                </span>
                <span className="text-xs font-semibold text-emerald-50">
                  {enabled ? "AGENT IS ACTIVE" : "AGENT IS PAUSED"}
                </span>
              </div>

              <h3 className="text-lg font-bold">
                {enabled ? "Your AI is working!" : "Your AI is paused"}
              </h3>
              <p className="mt-1 max-w-[220px] text-xs leading-5 text-emerald-50">
                {enabled
                  ? "Your assistant is ready to help manage customer conversations."
                  : "Turn on your assistant to resume automated tasks."}
              </p>
            </div>

            <div className="rounded-xl bg-white/15 p-3">
              <Sparkles size={26} />
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-white/20 pt-3">
            <span className="text-sm font-medium">AI Agent Control</span>

            <button
              onClick={() => setEnabled(!enabled)}
              aria-label={enabled ? "Pause AI agent" : "Enable AI agent"}
              className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                enabled
                  ? "bg-white text-emerald-700"
                  : "bg-slate-900 text-white"
              }`}
            >
              <Power size={13} />
              {enabled ? "ON" : "OFF"}
            </button>
          </div>
        </div>

        {/* Performance */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Today&apos;s Performance
            </h3>
            <span className="text-xs text-slate-400">Today</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600">
                <MessageCircle size={16} />
              </div>
              <p className="text-xl font-bold text-slate-900">248</p>
              <p className="text-xs text-slate-500">Messages handled</p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-600">
                <CheckCircle2 size={16} />
              </div>
              <p className="text-xl font-bold text-slate-900">186</p>
              <p className="text-xs text-slate-500">Tasks completed</p>
            </div>
          </div>
        </div>

        {/* Automation settings */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Automation Settings
            </h3>
            <Settings2 size={17} className="text-slate-400" />
          </div>

          <div className="space-y-3">
            {quickActions.map((item, index) => (
              <div key={item.label} className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    {item.label}
                  </p>
                  <p className="text-xs text-slate-400">{item.detail}</p>
                </div>

                <button
                  disabled={!enabled}
                  onClick={() =>
                    setFeatures((current) =>
                      current.map((value, i) =>
                        i === index ? !value : value
                      )
                    )
                  }
                  aria-label={`Toggle ${item.label}`}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                    features[index] && enabled
                      ? "bg-emerald-500"
                      : "bg-slate-200"
                  } disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  <span
                    className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition-all ${
                      features[index] && enabled
                        ? "left-6"
                        : "left-1"
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Recent activity */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Recent Activity
            </h3>
            <button className="flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700">
              View all <ArrowUpRight size={13} />
            </button>
          </div>

          <div className="space-y-4">
            {activities.map((activity) => {
              const Icon = activity.icon;

              return (
                <div key={activity.title} className="flex gap-3">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${activity.color}`}
                  >
                    <Icon size={17} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-800">
                      {activity.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {activity.description}
                    </p>
                    <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                      <Clock size={11} />
                      {activity.time}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Ask AI */}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!message.trim()) return;
            // Connect this form to your AI chat API.
            setMessage("");
          }}
          className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-3"
        >
          <div className="mb-2 flex items-center gap-2">
            <Zap size={15} className="text-emerald-600" />
            <span className="text-xs font-bold text-emerald-800">
              Ask your AI assistant
            </span>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-1.5">
            <input
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Ask anything about your store..."
              className="min-w-0 flex-1 bg-transparent px-2 py-1 text-xs text-slate-700 outline-none placeholder:text-slate-400"
            />
            <button
              type="submit"
              disabled={!message.trim()}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Send message"
            >
              <Send size={14} />
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
