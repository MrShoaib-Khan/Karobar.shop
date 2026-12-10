"use client";

import { CheckCircle2, Loader2, Send } from "lucide-react";
import { useState, type FormEvent } from "react";

import { buttonClasses } from "@/components/ui/Button";
import { Field, TextInput, Textarea } from "@/components/ui/Field";

type Errors = Partial<Record<"name" | "phone" | "businessName" | "city" | "message" | "_form", string>>;

/** Lead form → POST /api/contact (rate-limited, honeypot). Kept dependency-free for a small bundle. */
export default function ContactForm({ source = "landing" }: { source?: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [errors, setErrors] = useState<Errors>({});

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const body = Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)]));
    const next: Errors = {};
    if ((body.name ?? "").trim().length < 2) next.name = "Please tell us your name";
    if ((body.phone ?? "").replace(/\D/g, "").length < 10) next.phone = "Enter your WhatsApp number, e.g. 0300 1234567";
    setErrors(next);
    if (Object.keys(next).length) return;

    setState("sending");
    try {
      const res = await fetch("/api/contact", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, source }) });
      const json = (await res.json().catch(() => null)) as { success?: boolean; message?: string; errors?: Record<string, string[]> } | null;
      if (res.ok && json?.success) {
        setState("sent");
        return;
      }
      const fieldErrors: Errors = {};
      for (const [k, v] of Object.entries(json?.errors ?? {})) fieldErrors[k as keyof Errors] = v?.[0];
      if (!Object.keys(fieldErrors).length) fieldErrors._form = json?.message ?? "Something went wrong. Please try again.";
      setErrors(fieldErrors);
    } catch {
      setErrors({ _form: "No internet connection? Please try again." });
    }
    setState("idle");
  }

  if (state === "sent") {
    return (
      <div role="status" className="flex flex-col items-center rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-10 text-center">
        <CheckCircle2 size={40} className="text-emerald-600" aria-hidden />
        <p className="mt-3 text-lg font-bold text-slate-900">Shukriya! We got your message.</p>
        <p className="mt-1 text-sm text-slate-600">We&apos;ll WhatsApp you within one working day.</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name" required error={errors.name}>
          <TextInput name="name" autoComplete="name" maxLength={80} invalid={Boolean(errors.name)} />
        </Field>
        <Field label="WhatsApp number" required error={errors.phone}>
          <TextInput name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0300 1234567" maxLength={20} invalid={Boolean(errors.phone)} />
        </Field>
        <Field label="Business name" error={errors.businessName}>
          <TextInput name="businessName" autoComplete="organization" maxLength={120} invalid={Boolean(errors.businessName)} />
        </Field>
        <Field label="City" error={errors.city}>
          <TextInput name="city" autoComplete="address-level2" maxLength={80} invalid={Boolean(errors.city)} />
        </Field>
      </div>
      <Field label="What do you sell?" hint="Optional — e.g. lawn suits on Instagram, about 10 orders a day" error={errors.message}>
        <Textarea name="message" rows={3} maxLength={1000} invalid={Boolean(errors.message)} />
      </Field>
      {/* Honeypot: hidden from people and screen readers; bots fill it in. */}
      <div className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      {errors._form && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
          {errors._form}
        </p>
      )}
      <button type="submit" disabled={state === "sending"} className={buttonClasses("primary", "lg", "w-full sm:w-auto")}>
        {state === "sending" ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Send size={18} aria-hidden />}
        {state === "sending" ? "Sending…" : "Send — we'll WhatsApp you"}
      </button>
      <p className="text-xs text-slate-500">
        We only use your number to reply to you. See our{" "}
        <a href="/privacy" className="font-semibold text-emerald-700 underline-offset-2 hover:underline">
          privacy policy
        </a>
        .
      </p>
    </form>
  );
}
