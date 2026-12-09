"use client";

import { ArrowLeft, MessageSquareText } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button, Field, TextInput } from "@/components/ui";
import { formatPhone } from "@/lib/phone";

import { errorMessage, fieldError, type OtpIssued } from "./authClient";
import { FormMessage } from "./AuthShell";

const RESEND_SECONDS = 30;

/**
 * "Enter the 6-digit code" step. Auto-submits on the 6th digit, offers a resend after 30s
 * and shows the code itself outside production (`devCode`).
 */
export default function OtpCodeForm({
  issued,
  submitLabel,
  onVerify,
  onResend,
  onChangeNumber,
}: {
  issued: OtpIssued;
  submitLabel: string;
  /** Throws (ApiError) when the code is wrong. */
  onVerify: (code: string) => Promise<void>;
  onResend: () => Promise<OtpIssued>;
  onChangeNumber: () => void;
}) {
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState(issued.devCode);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const t = window.setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [secondsLeft]);

  const verify = async (value: string) => {
    if (verifying) return;
    if (!/^\d{6}$/.test(value)) {
      setError("Enter the 6-digit code from the SMS");
      return;
    }
    setError(null);
    setVerifying(true);
    try {
      await onVerify(value);
    } catch (err) {
      setError(fieldError(err, "code") ?? errorMessage(err));
      setCode("");
      inputRef.current?.focus();
      setVerifying(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void verify(code);
  };

  const resend = async () => {
    setResending(true);
    setError(null);
    setInfo(null);
    try {
      const next = await onResend();
      setDevCode(next.devCode);
      setCode("");
      setSecondsLeft(RESEND_SECONDS);
      setInfo("New code sent. Purana code ab kaam nahi karega.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setResending(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="flex items-start gap-3 rounded-xl bg-emerald-50 px-3.5 py-3 text-sm text-emerald-900">
        <MessageSquareText size={18} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden />
        <p>
          We sent a 6-digit code to <span className="whitespace-nowrap font-semibold">{formatPhone(issued.phone)}</span>.
          <span className="block text-emerald-800/80">SMS mein aaya code yahan likhein.</span>
        </p>
      </div>

      <Field label="6-digit code" error={error ?? undefined}>
        <TextInput
          ref={inputRef}
          name="code"
          value={code}
          onChange={(e) => {
            const value = e.target.value.replace(/\D/g, "").slice(0, 6);
            setCode(value);
            if (value.length === 6) void verify(value);
          }}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          placeholder="••••••"
          autoFocus
          className="h-14 text-center text-2xl font-bold tracking-[0.5em] sm:text-2xl"
        />
      </Field>

      {devCode && (
        <FormMessage tone="info">
          Test mode: your code is{" "}
          <button
            type="button"
            className="font-mono font-bold underline underline-offset-2"
            onClick={() => {
              setCode(devCode);
              void verify(devCode);
            }}
          >
            {devCode}
          </button>{" "}
          (no SMS is sent in development).
        </FormMessage>
      )}
      {info && <FormMessage tone="success">{info}</FormMessage>}

      <Button type="submit" size="lg" fullWidth loading={verifying}>
        {submitLabel}
      </Button>

      <div className="flex items-center justify-between gap-2 text-sm">
        <button type="button" onClick={onChangeNumber} className="inline-flex min-h-11 items-center gap-1.5 font-medium text-slate-600 hover:text-slate-900">
          <ArrowLeft size={16} aria-hidden />
          Change number
        </button>
        {secondsLeft > 0 ? (
          <span className="text-slate-500">Resend in {secondsLeft}s</span>
        ) : (
          <Button type="button" variant="ghost" onClick={resend} loading={resending} className="-mr-3 text-emerald-700">
            Resend code
          </Button>
        )}
      </div>
    </form>
  );
}
