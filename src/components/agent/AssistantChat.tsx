"use client";

import { useMutation } from "@tanstack/react-query";
import { Send, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button, Modal } from "@/components/ui";
import { apiPost } from "@/lib/fetcher";
import type { AssistantAnswer } from "@/services/agent/assistant";

import { Bubble, SuggestionChips, SystemNote, Transcript, TypingBubble } from "./ChatBits";

type Turn = { id: number; role: "user" | "assistant"; text: string; error?: boolean };

const SUGGESTIONS = [
  { label: "Sales today", value: "How much did I sell today?" },
  { label: "Pending orders", value: "How many orders are pending?" },
  { label: "Low stock", value: "Which products are low on stock?" },
  { label: "Best sellers this week", value: "What are my best selling products this week?" },
  { label: "AI agent today", value: "How many messages did the AI agent answer today?" },
  { label: "Sales this month", value: "What are my sales this month?" },
];

let turnId = 0;

/** Chat state for the store assistant (kept by the caller so a question can be asked before the panel opens). */
export function useAssistantChat() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const ask = useMutation({
    mutationFn: (body: { question: string; history: { role: "user" | "assistant"; text: string }[] }) => apiPost<AssistantAnswer>("/api/agent/assistant", body),
  });

  const send = (question: string) => {
    const q = question.trim();
    if (!q || ask.isPending) return;
    const history = turns.filter((t) => !t.error).slice(-10).map((t) => ({ role: t.role, text: t.text }));
    setTurns((prev) => [...prev, { id: ++turnId, role: "user", text: q }]);
    ask.mutate(
      { question: q, history },
      {
        onSuccess: (res) => setTurns((prev) => [...prev, { id: ++turnId, role: "assistant", text: res.answer }]),
        onError: (e) => setTurns((prev) => [...prev, { id: ++turnId, role: "assistant", text: e instanceof Error ? e.message : "Something went wrong", error: true }]),
      }
    );
  };

  return { turns, send, pending: ask.isPending };
}

export type AssistantChatState = ReturnType<typeof useAssistantChat>;

/** "Ask anything about your store" — chat panel (bottom sheet on phones). */
export default function AssistantChat({ open, onClose, chat }: { open: boolean; onClose: () => void; chat: AssistantChatState }) {
  const [draft, setDraft] = useState("");
  const { turns, send } = chat;
  const ask = { isPending: chat.pending };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = draft;
    setDraft("");
    send(q);
  };

  return (
    <Modal open={open} onClose={onClose} title="Ask about your store" description="Answers come from your real orders, products and AI chats." size="lg">
      <div className="-mx-1 flex h-[min(60dvh,520px)] flex-col gap-3">
        <Transcript deps={[turns.length, ask.isPending]} className="rounded-xl bg-slate-50 px-3 py-3">
          {turns.length === 0 && (
            <div className="mx-auto max-w-sm py-6 text-center">
              <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <Sparkles size={20} aria-hidden />
              </div>
              <p className="text-sm font-semibold text-slate-700">What would you like to know?</p>
              <p className="mt-1 text-xs text-slate-500">Try “Aaj kitni sale hui?” or pick a question below.</p>
            </div>
          )}
          {turns.map((t) =>
            t.error ? (
              <SystemNote key={t.id}>{t.text}</SystemNote>
            ) : (
              <Bubble key={t.id} side={t.role === "user" ? "right" : "left"}>
                {t.text}
              </Bubble>
            )
          )}
          {ask.isPending && <TypingBubble label="Assistant is thinking" />}
        </Transcript>
        <SuggestionChips items={SUGGESTIONS} onPick={send} disabled={ask.isPending} />
        <form onSubmit={submit} className="flex items-center gap-2">
          <label htmlFor="assistant-input" className="sr-only">
            Your question
          </label>
          <input
            id="assistant-input"
            data-autofocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ask anything about your store…"
            maxLength={500}
            autoComplete="off"
            className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-[15px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10 sm:text-sm"
          />
          <Button type="submit" size="icon" disabled={!draft.trim() || ask.isPending} aria-label="Ask">
            <Send size={17} />
          </Button>
        </form>
      </div>
    </Modal>
  );
}
