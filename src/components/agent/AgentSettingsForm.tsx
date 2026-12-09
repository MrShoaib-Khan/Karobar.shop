"use client";

import { ChevronDown, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Button, Card, CardBody, CardHeader, Checkbox, Field, Select, TextInput, Textarea, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { isApiError } from "@/lib/fetcher";
import type { AgentSettingsUpdateInput } from "@/validators/agent";

import { ChipsInput } from "./ChipsInput";
import { useSaveAgentSettings, type AgentSettingsDTO } from "./hooks";

const TONES = [
  { value: "friendly", label: "Friendly" },
  { value: "professional", label: "Professional" },
  { value: "casual", label: "Casual" },
];

const LANGUAGES = [
  { value: "auto", label: "Same as the customer (recommended)" },
  { value: "roman_ur", label: "Always Roman Urdu" },
  { value: "ur", label: "Always Urdu (اردو)" },
  { value: "en", label: "Always English" },
];

type Form = Omit<AgentSettingsDTO, "enabled" | "updatedAt" | "spamLimits"> & { spamLimits: { perMinute: string; perDay: string } };

const toForm = (s: AgentSettingsDTO): Form => ({
  agentName: s.agentName,
  tone: s.tone,
  language: s.language,
  greetingMessage: s.greetingMessage,
  closedMessage: s.closedMessage,
  handoffMessage: s.handoffMessage,
  handoffKeywords: s.handoffKeywords,
  canCreateOrders: s.canCreateOrders,
  confirmBeforeOrder: s.confirmBeforeOrder,
  faqs: s.faqs,
  instructions: s.instructions,
  spamLimits: { perMinute: String(s.spamLimits.perMinute ?? 20), perDay: String(s.spamLimits.perDay ?? 200) },
});

const toBody = (f: Form): AgentSettingsUpdateInput => ({
  ...f,
  tone: f.tone as AgentSettingsUpdateInput["tone"],
  language: f.language as AgentSettingsUpdateInput["language"],
  faqs: f.faqs,
  spamLimits: { perMinute: Number(f.spamLimits.perMinute || 0), perDay: Number(f.spamLimits.perDay || 0) },
});

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 5);

export default function AgentSettingsForm({ settings }: { settings: AgentSettingsDTO }) {
  const toast = useToast();
  const save = useSaveAgentSettings();
  const [form, setForm] = useState<Form>(() => toForm(settings));
  const [saved, setSaved] = useState(() => JSON.stringify(toForm(settings)));
  const dirty = JSON.stringify(form) !== saved;
  const err = (field: string) => (isApiError(save.error) ? save.error.fieldError(field) : undefined);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Drop empty question rows first so error positions (faqs.N) match what's on screen.
    const cleaned = { ...form, faqs: form.faqs.filter((q) => q.question.trim() || q.answer.trim()) };
    if (cleaned.faqs.length !== form.faqs.length) setForm(cleaned);
    save.mutate(toBody(cleaned), {
      onSuccess: (data) => {
        const next = toForm(data.settings);
        setForm(next);
        setSaved(JSON.stringify(next));
        toast.success("AI agent settings saved");
      },
      onError: (error) => {
        if (isApiError(error) && (error.fieldError("spamLimits.perMinute") || error.fieldError("spamLimits.perDay"))) setAdvancedOpen(true);
        toast.error(error instanceof Error ? error.message : "Couldn't save");
      },
    });
  };

  const setFaq = (index: number, key: "question" | "answer", value: string) =>
    set(
      "faqs",
      form.faqs.map((f, i) => (i === index ? { ...f, [key]: value } : f))
    );

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Card>
        <CardHeader title="Basics" description="How your assistant introduces itself and talks." />
        <CardBody className="space-y-4">
          <Field label="Assistant name" required error={err("agentName")} hint="Customers see this name, e.g. “Hina from Hina Lawn House”.">
            <TextInput value={form.agentName} onChange={(e) => set("agentName", e.target.value)} maxLength={40} />
          </Field>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Tone" error={err("tone")}>
              <Select value={form.tone} onChange={(e) => set("tone", e.target.value as Form["tone"])} options={TONES} />
            </Field>
            <Field label="Reply language" error={err("language")} hint="Auto replies in Urdu, Roman Urdu or English — whatever the customer writes.">
              <Select value={form.language} onChange={(e) => set("language", e.target.value as Form["language"])} options={LANGUAGES} />
            </Field>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Messages" description="Fixed messages the assistant sends." />
        <CardBody className="space-y-4">
          <Field label="Greeting" required error={err("greetingMessage")} hint="Sent with the first reply to a new customer.">
            <Textarea rows={2} value={form.greetingMessage} onChange={(e) => set("greetingMessage", e.target.value)} maxLength={1000} />
          </Field>
          <Field
            label="When you're closed"
            required
            error={err("closedMessage")}
            hint={
              <>
                Sent once when someone writes outside your{" "}
                <Link href="/dashboard/settings?tab=hours" className="font-semibold text-emerald-700 underline-offset-2 hover:underline">
                  opening hours
                </Link>
                . The assistant still answers questions, but orders wait for you.
              </>
            }
          >
            <Textarea rows={2} value={form.closedMessage} onChange={(e) => set("closedMessage", e.target.value)} maxLength={1000} />
          </Field>
          <Field label="When a person takes over" required error={err("handoffMessage")} hint="Sent when the chat is handed to you.">
            <Textarea rows={2} value={form.handoffMessage} onChange={(e) => set("handoffMessage", e.target.value)} maxLength={1000} />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Hand chats to you" description="The assistant stops and lets you reply." />
        <CardBody className="space-y-2">
          <Field label="Handoff words" error={err("handoffKeywords") ?? err("handoffKeywords.0")} hint="Press Enter after each word. Complaints, abuse and “I want a person” are always handed to you.">
            <ChipsInput value={form.handoffKeywords} onChange={(v) => set("handoffKeywords", v)} placeholder="e.g. manager, wholesale" />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Orders" description="Orders go through your normal order list and stock." />
        <CardBody className="space-y-1">
          <Checkbox
            checked={form.canCreateOrders}
            onChange={(e) => set("canCreateOrders", e.target.checked)}
            label="Let the assistant book orders"
            description="Off: it collects the details and hands the chat to you to book."
          />
          <Checkbox
            checked={form.confirmBeforeOrder}
            disabled={!form.canCreateOrders}
            onChange={(e) => set("confirmBeforeOrder", e.target.checked)}
            label="Ask the customer to confirm first"
            description="Sends a summary (items, total, address) and books only after “yes”."
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Questions & answers"
          description="Delivery charges, return policy, sizes… The assistant uses these answers as they are."
          action={
            <Button variant="secondary" size="sm" icon={<Plus size={15} />} onClick={() => set("faqs", [...form.faqs, { question: "", answer: "" }])} disabled={form.faqs.length >= 30}>
              Add
            </Button>
          }
        />
        <CardBody className="space-y-3">
          {form.faqs.length === 0 && <p className="text-sm text-slate-500">No questions yet. Add the ones customers ask every day, like “Delivery charges kitne hain?”.</p>}
          {form.faqs.map((faq, i) => (
            <div key={i} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="flex items-start gap-2">
                <Field label={`Question ${i + 1}`} error={err(`faqs.${i}.question`)} className="flex-1">
                  <TextInput value={faq.question} onChange={(e) => setFaq(i, "question", e.target.value)} placeholder="Delivery charges kitne hain?" maxLength={300} />
                </Field>
                <Button variant="ghost" size="icon" className="mt-7 shrink-0 text-slate-500 hover:text-red-600" aria-label={`Remove question ${i + 1}`} onClick={() => set("faqs", form.faqs.filter((_, j) => j !== i))}>
                  <Trash2 size={17} />
                </Button>
              </div>
              <Field label="Answer" error={err(`faqs.${i}.answer`)}>
                <Textarea rows={2} value={faq.answer} onChange={(e) => setFaq(i, "answer", e.target.value)} placeholder="Rs 200 all over Pakistan, free above Rs 5,000." maxLength={1000} />
              </Field>
            </div>
          ))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Extra instructions" description="Anything else the assistant should know or always do." />
        <CardBody>
          <Field label="Instructions" error={err("instructions")} hint="E.g. “Mention our Eid sale. Never promise same-day delivery.”">
            <Textarea rows={4} value={form.instructions} onChange={(e) => set("instructions", e.target.value)} maxLength={4000} />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <button
          type="button"
          onClick={() => setAdvancedOpen((o) => !o)}
          aria-expanded={advancedOpen}
          className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left sm:px-5"
        >
          <span>
            <span className="block text-base font-bold text-slate-900">Advanced</span>
            <span className="block text-sm text-slate-500">Spam limits per customer</span>
          </span>
          <ChevronDown size={18} className={advancedOpen ? "rotate-180 text-slate-500 transition" : "text-slate-500 transition"} aria-hidden />
        </button>
        {advancedOpen && (
          <CardBody className="space-y-3 border-t border-slate-100">
            <p className="text-sm text-slate-500">Above these limits the assistant goes quiet and hands the chat to you once.</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Per minute" error={err("spamLimits.perMinute")}>
                <TextInput inputMode="numeric" value={form.spamLimits.perMinute} onChange={(e) => set("spamLimits", { ...form.spamLimits, perMinute: digits(e.target.value) })} />
              </Field>
              <Field label="Per day" error={err("spamLimits.perDay")}>
                <TextInput inputMode="numeric" value={form.spamLimits.perDay} onChange={(e) => set("spamLimits", { ...form.spamLimits, perDay: digits(e.target.value) })} />
              </Field>
            </div>
          </CardBody>
        )}
      </Card>

      <div
        className={cn(
          "z-10 rounded-2xl border border-slate-200/80 bg-white/95 px-3 py-3 shadow-card backdrop-blur",
          dirty && "sticky bottom-2 ring-1 ring-emerald-200 sm:bottom-3"
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <p className="hidden text-sm text-slate-500 sm:block">{dirty ? "You have unsaved changes." : "All changes saved."}</p>
          <Button type="submit" loading={save.isPending} disabled={!dirty && !save.isPending} className="w-full sm:w-auto">
            Save changes
          </Button>
        </div>
      </div>
    </form>
  );
}
