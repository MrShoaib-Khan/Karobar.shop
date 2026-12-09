"use client";

import { useMutation } from "@tanstack/react-query";
import { FlaskConical, MapPin, Mic, RotateCcw, Send } from "lucide-react";
import { useState, type FormEvent } from "react";
import { FaInstagram, FaWhatsapp } from "react-icons/fa";

import { Button, Card, Checkbox } from "@/components/ui";
import { HANDOFF_REASON_LABELS } from "@/lib/agent/handoff";
import { apiPost } from "@/lib/fetcher";
import { cn } from "@/lib/cn";
import type { PlaygroundResult } from "@/services/agent/playground";
import type { PlaygroundInput } from "@/validators/agent";

import { Bubble, SuggestionChips, SystemNote, Transcript, TypingBubble } from "./ChatBits";

type Channel = "whatsapp" | "instagram";
type Line =
  | { id: number; role: "customer"; text: string }
  | { id: number; role: "agent"; text: string; meta?: string }
  | { id: number; role: "note"; text: string; tone: "amber" | "slate" };

const TOOL_LABELS: Record<string, string> = {
  searchProducts: "searched products",
  getProduct: "checked a product",
  suggestAlternatives: "found alternatives",
  createOrder: "order",
  getOrderStatus: "checked order status",
  handoffToHuman: "asked for you",
};
const PATH_LABELS: Record<string, string> = {
  greeting: "greeting",
  voice_note: "voice note rule",
  location_pin: "location saved",
  media: "picture rule",
  handoff_rule: "handoff rule",
};

function metaLine(meta: Record<string, unknown>): string | undefined {
  const parts: string[] = [];
  const tools = (meta.toolCalls as { name: string; code?: string }[] | undefined) ?? [];
  for (const t of tools) {
    const label = TOOL_LABELS[t.name] ?? t.name;
    parts.push(t.name === "createOrder" ? (t.code === "needs_confirmation" ? "order summary" : t.code ? `order: ${t.code.toLowerCase().replace(/_/g, " ")}` : "test order checked") : label);
  }
  const path = typeof meta.path === "string" ? PATH_LABELS[meta.path] : undefined;
  if (path) parts.push(path);
  const guard = meta.guard as { regenerated?: boolean } | undefined;
  if (guard?.regenerated) parts.push("price re-checked");
  if (typeof meta.durationMs === "number" && meta.path === "model") parts.push(`${(meta.durationMs / 1000).toFixed(1)}s`);
  return parts.length ? [...new Set(parts)].join(" · ") : undefined;
}

const SUGGESTIONS = [
  { label: "Assalam o Alaikum", value: "Assalam o Alaikum" },
  { label: "Kya kya available hai?", value: "Aap ke paas kya kya available hai?" },
  { label: "Price?", value: "Is the lawn suit available? What's the price?" },
  { label: "Mera order kahan hai?", value: "Mera order kahan hai?" },
  { label: "یہ کتنے کا ہے؟", value: "یہ کتنے کا ہے؟" },
  { label: "Talk to a person", value: "I want to talk to a real person" },
];

let lineId = 0;

/** Sandbox chat against the real engine. Test chats never reach the inbox; orders are not saved. */
export default function Playground({ agentEnabled }: { agentEnabled: boolean }) {
  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [lines, setLines] = useState<Line[]>([]);
  const [engineState, setEngineState] = useState<PlaygroundInput["state"]>({});
  const [ignoreHours, setIgnoreHours] = useState(false);
  const [draft, setDraft] = useState("");

  const send = useMutation({
    mutationFn: (body: PlaygroundInput) => apiPost<PlaygroundResult>("/api/agent/playground", body),
  });

  const history = lines.filter((l): l is Extract<Line, { role: "customer" | "agent" }> => l.role !== "note").map((l) => ({ role: l.role, text: l.text }));

  const push = (message: PlaygroundInput["message"], shown: string) => {
    if (send.isPending) return;
    setLines((prev) => [...prev, { id: ++lineId, role: "customer", text: shown }]);
    send.mutate(
      { channelType: channel, message, history, state: engineState, ignoreHours },
      {
        onSuccess: (res) => {
          setEngineState(res.state as PlaygroundInput["state"]);
          const meta = metaLine(res.meta);
          const next: Line[] = res.replies.map((r, i, all) => ({ id: ++lineId, role: "agent" as const, text: r.type === "text" ? r.text : `[template ${r.name}]`, meta: i === all.length - 1 ? meta : undefined }));
          if (res.handoff) {
            const reason = res.handoffReason ? HANDOFF_REASON_LABELS[res.handoffReason] ?? res.handoffReason : "Needs you";
            next.push({
              id: ++lineId,
              role: "note",
              tone: "amber",
              text: res.handoffReason === "agent_disabled" ? "Your agent is off — turn it on to test it." : `Handed to you: ${reason}. In a real chat the agent now waits for your reply.`,
            });
          } else if (!res.replies.length) {
            next.push({ id: ++lineId, role: "note", tone: "slate", text: "The agent stayed quiet (spam limit)." });
          }
          setLines((prev) => [...prev, ...next]);
        },
        onError: (error) => setLines((prev) => [...prev, { id: ++lineId, role: "note", tone: "amber", text: error instanceof Error ? error.message : "Something went wrong" }]),
      }
    );
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    push({ type: "text", text }, text);
  };

  const reset = () => {
    setLines([]);
    setEngineState({});
    send.reset();
  };

  const switchChannel = (c: Channel) => {
    if (c === channel) return;
    setChannel(c);
    reset();
  };

  return (
    <Card className="flex h-[calc(100dvh-14rem)] min-h-[460px] flex-col overflow-hidden lg:h-[min(82dvh,780px)] lg:min-h-[560px]">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <FlaskConical size={18} className="text-emerald-600" aria-hidden />
            Try your agent
          </h2>
          <p className="text-xs text-slate-500">Test chats never reach your inbox.</p>
        </div>
        <div className="flex items-center gap-1.5">
          <div role="radiogroup" aria-label="Channel" className="flex rounded-xl bg-slate-100 p-1">
            {(["whatsapp", "instagram"] as const).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={channel === c}
                aria-label={c === "whatsapp" ? "WhatsApp" : "Instagram"}
                onClick={() => switchChannel(c)}
                className={cn("flex h-9 w-10 items-center justify-center rounded-lg transition", channel === c ? "bg-white shadow-sm" : "text-slate-500 hover:text-slate-800")}
              >
                {c === "whatsapp" ? <FaWhatsapp size={18} className={channel === c ? "text-[#25D366]" : ""} /> : <FaInstagram size={18} className={channel === c ? "text-[#E1306C]" : ""} />}
              </button>
            ))}
          </div>
          <Button variant="ghost" size="icon" onClick={reset} aria-label="Start a new test chat" title="New chat">
            <RotateCcw size={17} />
          </Button>
        </div>
      </div>

      <Transcript deps={[lines.length, send.isPending]} className="bg-[linear-gradient(180deg,#f8fafc,#f1f5f9)] px-3 py-4 sm:px-4">
        {lines.length === 0 && (
          <div className="mx-auto max-w-xs py-6 text-center">
            <p className="text-sm font-semibold text-slate-700">Send a message as a customer</p>
            <p className="mt-1 text-xs text-slate-500">
              {agentEnabled ? "Your agent answers with your real products, prices and orders. Test orders are checked but never saved." : "Your agent is off. Turn it on to try it here."}
            </p>
          </div>
        )}
        {lines.map((l) =>
          l.role === "note" ? (
            <SystemNote key={l.id} tone={l.tone}>
              {l.text}
            </SystemNote>
          ) : (
            <Bubble key={l.id} side={l.role === "customer" ? "right" : "left"} footer={l.role === "agent" ? l.meta : undefined}>
              {l.text}
            </Bubble>
          )
        )}
        {send.isPending && <TypingBubble label="Agent is typing" />}
      </Transcript>

      <div className="space-y-2 border-t border-slate-100 bg-white px-3 pb-3 pt-2.5 sm:px-4">
        <SuggestionChips items={SUGGESTIONS} onPick={(v) => push({ type: "text", text: v }, v)} disabled={send.isPending} />
        <form onSubmit={submit} className="flex items-center gap-1.5">
          <Button variant="ghost" size="icon" onClick={() => push({ type: "audio" }, "🎤 Voice note")} disabled={send.isPending} aria-label="Send a test voice note" title="Voice note">
            <Mic size={18} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => push({ type: "location", latitude: 31.5204, longitude: 74.3587, name: "Customer location", address: "Gulberg III, Lahore" }, "📍 Location pin")}
            disabled={send.isPending}
            aria-label="Send a test location pin"
            title="Location pin"
          >
            <MapPin size={18} />
          </Button>
          <label htmlFor="playground-input" className="sr-only">
            Message
          </label>
          <input
            id="playground-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Type a message…"
            maxLength={2000}
            autoComplete="off"
            className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-[15px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10 sm:text-sm"
          />
          <Button type="submit" size="icon" disabled={!draft.trim() || send.isPending} aria-label="Send">
            <Send size={17} />
          </Button>
        </form>
        <Checkbox
          checked={ignoreHours}
          onChange={(e) => setIgnoreHours(e.target.checked)}
          label="Pretend the shop is open"
          description="To try ordering outside your opening hours."
          className="min-h-0 py-0.5"
        />
      </div>
    </Card>
  );
}
