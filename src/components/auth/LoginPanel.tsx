"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, PasswordInput, Tabs, TextInput } from "@/components/ui";
import { apiPost } from "@/lib/fetcher";

import { destinationAfterAuth, errorMessage, fieldError, requestCode, type AuthResult, type OtpIssued } from "./authClient";
import AuthShell, { AuthCard, FormMessage } from "./AuthShell";
import OtpCodeForm from "./OtpCodeForm";

type Mode = "phone" | "email";

export default function LoginPanel() {
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const [mode, setMode] = useState<Mode>("phone");

  const finish = (result: AuthResult) => {
    window.location.assign(destinationAfterAuth(result.redirectTo, next));
  };

  return (
    <AuthShell>
      <AuthCard title="Welcome back" subtitle="Log in to manage your shop, orders and customers.">
        <Tabs<Mode>
          ariaLabel="Login method"
          value={mode}
          onChange={setMode}
          items={[
            { value: "phone", label: "Phone (OTP)" },
            { value: "email", label: "Email & password" },
          ]}
          className="mb-5"
        />
        {mode === "phone" ? <PhoneLogin onDone={finish} /> : <EmailLogin onDone={finish} onUseCode={() => setMode("phone")} />}
      </AuthCard>
      <p className="mt-5 text-center text-sm text-slate-600">
        New to Karobar.shop?{" "}
        <Link href="/auth/register" className="-my-3 inline-block py-3 font-semibold text-emerald-700 hover:underline">
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}

function PhoneLogin({ onDone }: { onDone: (result: AuthResult) => void }) {
  const [phone, setPhone] = useState("");
  const [issued, setIssued] = useState<OtpIssued | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [sending, setSending] = useState(false);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSending(true);
    try {
      setIssued(await requestCode(phone, "login"));
    } catch (err) {
      setError(err);
    } finally {
      setSending(false);
    }
  };

  if (issued) {
    return (
      <OtpCodeForm
        issued={issued}
        submitLabel="Verify & log in"
        onVerify={async (code) => onDone(await apiPost<AuthResult>("/api/auth/otp/verify", { purpose: "login", phone: issued.phone, code }))}
        onResend={() => requestCode(issued.phone, "login")}
        onChangeNumber={() => setIssued(null)}
      />
    );
  }

  const phoneError = fieldError(error, "phone");
  const notFound = error && (error as { code?: string }).code === "ACCOUNT_NOT_FOUND";

  return (
    <form onSubmit={send} className="space-y-4" noValidate>
      <Field label="Phone number" hint="Apna number likhein — hum SMS par code bhejenge." error={notFound ? undefined : phoneError}>
        <TextInput
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0300 1234567"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
          autoFocus
        />
      </Field>
      {notFound ? (
        <FormMessage tone="info">
          No account uses this number yet.{" "}
          <Link href="/auth/register" className="font-semibold underline">
            Sign up instead
          </Link>
        </FormMessage>
      ) : error && !phoneError ? (
        <FormMessage>{errorMessage(error)}</FormMessage>
      ) : null}
      <Button type="submit" size="lg" fullWidth loading={sending}>
        Send code
      </Button>
    </form>
  );
}

function EmailLogin({ onDone, onUseCode }: { onDone: (result: AuthResult) => void; onUseCode: () => void }) {
  const [emailOrPhone, setEmailOrPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      onDone(await apiPost<AuthResult>("/api/auth/login", { emailOrPhone, password }));
    } catch (err) {
      setError(err);
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Email or phone" error={fieldError(error, "emailOrPhone")}>
        <TextInput
          name="emailOrPhone"
          autoComplete="username"
          placeholder="you@example.com or 0300 1234567"
          value={emailOrPhone}
          onChange={(e) => setEmailOrPhone(e.target.value)}
          required
        />
      </Field>
      <PasswordInput label="Password" name="password" value={password} onChange={(e) => setPassword(e.target.value)} error={fieldError(error, "password")} autoComplete="current-password" />
      {error && !fieldError(error, "emailOrPhone") && !fieldError(error, "password") ? <FormMessage>{errorMessage(error)}</FormMessage> : null}
      <Button type="submit" size="lg" fullWidth loading={loading}>
        Log in
      </Button>
      <p className="text-center text-sm text-slate-500">
        Forgot your password?{" "}
        <button type="button" onClick={onUseCode} className="min-h-11 font-semibold text-emerald-700 hover:underline">
          Log in with an SMS code
        </button>
      </p>
    </form>
  );
}
