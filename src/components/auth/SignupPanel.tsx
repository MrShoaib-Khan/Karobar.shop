"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Gift, LinkIcon } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { Button, ButtonLink, Field, PasswordInput, Skeleton, TextInput } from "@/components/ui";
import { apiGet, apiPost, isApiError } from "@/lib/fetcher";

import { destinationAfterAuth, errorMessage, requestCode, type AuthResult, type OtpIssued } from "./authClient";
import AuthShell, { AuthCard, FormMessage } from "./AuthShell";
import OtpCodeForm from "./OtpCodeForm";

interface InvitePreview {
  businessName: string;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  planType: "free" | "custom";
  message: string | null;
  expiresAt: string;
}

type InviteState = { status: "none" } | { status: "loading" } | { status: "valid"; invite: InvitePreview } | { status: "invalid"; message: string };

const FIELDS = ["fullName", "businessName", "phone", "email", "password"] as const;
type FormField = (typeof FIELDS)[number];
type FormValues = Record<FormField, string>;
type FormErrors = Partial<Record<FormField, string>>;

const EMPTY: FormValues = { fullName: "", businessName: "", phone: "", email: "", password: "" };

/** E.164 Pakistani numbers are shown the way people type them: 03001234567. */
function localPhone(e164: string | null): string {
  if (!e164) return "";
  return e164.startsWith("+92") ? `0${e164.slice(3)}` : e164;
}

function errorsFrom(error: unknown): FormErrors {
  if (!isApiError(error)) return {};
  const out: FormErrors = {};
  for (const field of FIELDS) {
    const message = error.fieldError(field);
    if (message) out[field] = message;
  }
  return out;
}

export default function SignupPanel() {
  const searchParams = useSearchParams();
  const inviteToken = searchParams.get("invite");
  const next = searchParams.get("next");

  const [invite, setInvite] = useState<InviteState>(inviteToken ? { status: "loading" } : { status: "none" });
  const [values, setValues] = useState<FormValues>(EMPTY);
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [issued, setIssued] = useState<OtpIssued | null>(null);

  useEffect(() => {
    if (!inviteToken) return;
    let cancelled = false;
    apiGet<InvitePreview>(`/api/auth/invites/${encodeURIComponent(inviteToken)}`)
      .then((data) => {
        if (cancelled) return;
        setInvite({ status: "valid", invite: data });
        setValues((v) => ({
          ...v,
          fullName: v.fullName || data.fullName || "",
          businessName: v.businessName || data.businessName,
          phone: v.phone || localPhone(data.phone),
          email: v.email || data.email || "",
        }));
      })
      .catch((err) => !cancelled && setInvite({ status: "invalid", message: errorMessage(err) }));
    return () => {
      cancelled = true;
    };
  }, [inviteToken]);

  const set = (field: FormField) => (e: { target: { value: string } }) => {
    setValues((v) => ({ ...v, [field]: e.target.value }));
    if (errors[field]) setErrors((all) => ({ ...all, [field]: undefined }));
  };

  const sendCode = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const missing: FormErrors = {};
    if (values.fullName.trim().length < 3) missing.fullName = "Please enter your full name";
    if (values.businessName.trim().length < 2) missing.businessName = "Please enter your business name";
    if (!values.phone.trim()) missing.phone = "Phone number is required";
    if (Object.keys(missing).length) {
      setErrors(missing);
      return;
    }
    setSending(true);
    try {
      setIssued(await requestCode(values.phone, "signup"));
    } catch (err) {
      const fieldErrors = errorsFrom(err);
      setErrors(fieldErrors);
      if (!Object.keys(fieldErrors).length) setFormError(errorMessage(err));
      else if (isApiError(err) && err.code === "PHONE_ALREADY_EXISTS") setFormError(err.message);
    } finally {
      setSending(false);
    }
  };

  const verify = async (code: string) => {
    if (!issued) return;
    try {
      const result = await apiPost<AuthResult>("/api/auth/otp/verify", {
        purpose: "signup",
        ...values,
        phone: issued.phone,
        code,
        inviteToken: inviteToken ?? undefined,
      });
      window.location.assign(destinationAfterAuth(result.redirectTo, next));
    } catch (err) {
      // Problems with the details (email taken, weak password…) → back to the form.
      const fieldErrors = errorsFrom(err);
      if (Object.keys(fieldErrors).length) {
        setErrors(fieldErrors);
        setFormError(errorMessage(err));
        setIssued(null);
        return;
      }
      if (isApiError(err) && err.code?.startsWith("INVITE_")) {
        setInvite({ status: "invalid", message: err.message });
        setIssued(null);
        return;
      }
      throw err;
    }
  };

  if (invite.status === "invalid") {
    return (
      <AuthShell>
        <AuthCard title="This invite link doesn't work" subtitle={invite.message}>
          <div className="flex flex-col gap-2 sm:flex-row">
            <ButtonLink href="/auth/register" size="lg" fullWidth>
              Sign up without invite
            </ButtonLink>
            <ButtonLink href="/auth/login" variant="secondary" size="lg" fullWidth>
              Log in
            </ButtonLink>
          </div>
        </AuthCard>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <AuthCard
        title={issued ? "Verify your number" : "Create your shop account"}
        subtitle={issued ? "One last step — then your shop is ready." : "Set up your shop in about a minute."}
      >
        {invite.status === "loading" && <Skeleton className="mb-5 h-16 w-full rounded-xl" />}
        {invite.status === "valid" && !issued && (
          <div className="mb-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-900">
            <Gift size={18} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden />
            <p>
              <span className="font-semibold">You&apos;re invited!</span>{" "}
              {invite.invite.planType === "free" ? "Your account starts on a free plan." : "Your account starts on the plan agreed with our team."}
              {invite.invite.message && <span className="mt-1 block text-emerald-800/80">{invite.invite.message}</span>}
            </p>
          </div>
        )}

        {issued ? (
          <OtpCodeForm
            issued={issued}
            submitLabel="Verify & create account"
            onVerify={verify}
            onResend={() => requestCode(issued.phone, "signup")}
            onChangeNumber={() => setIssued(null)}
          />
        ) : (
          <form onSubmit={sendCode} className="space-y-4" noValidate>
            <Field label="Your name" required error={errors.fullName}>
              <TextInput name="fullName" autoComplete="name" placeholder="e.g. Ayesha Khan" value={values.fullName} onChange={set("fullName")} />
            </Field>
            <Field label="Business name" required error={errors.businessName}>
              <TextInput name="businessName" autoComplete="organization" placeholder="e.g. Ayesha's Boutique" value={values.businessName} onChange={set("businessName")} />
            </Field>
            <Field label="Phone number" required error={errors.phone} hint="We'll send a 6-digit code to verify it.">
              <TextInput name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0300 1234567" value={values.phone} onChange={set("phone")} />
            </Field>
            <Field label="Email (optional)" error={errors.email}>
              <TextInput name="email" type="email" autoComplete="email" placeholder="you@example.com" value={values.email} onChange={set("email")} />
            </Field>
            <PasswordInput
              label="Password (optional)"
              name="new-password"
              required={false}
              value={values.password}
              onChange={set("password")}
              error={errors.password}
              showStrength
              placeholder="At least 8 characters"
              hint="Skip it if you like — you can always log in with an SMS code."
            />
            {formError && <FormMessage>{formError}</FormMessage>}
            <Button type="submit" size="lg" fullWidth loading={sending}>
              Continue
            </Button>
            <p className="text-center text-xs text-slate-500">
              By continuing you agree to our{" "}
              <Link href="/terms" target="_blank" className="font-semibold text-slate-700 underline underline-offset-2">
                terms
              </Link>{" "}
              and{" "}
              <Link href="/privacy" target="_blank" className="font-semibold text-slate-700 underline underline-offset-2">
                privacy policy
              </Link>
              .
            </p>
          </form>
        )}
      </AuthCard>
      <p className="mt-5 text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link href="/auth/login" className="-my-3 inline-block py-3 font-semibold text-emerald-700 hover:underline">
          Log in
        </Link>
      </p>
      {inviteToken && invite.status === "valid" && (
        <p className="mt-2 flex items-center justify-center gap-1.5 text-xs text-slate-400">
          <LinkIcon size={12} aria-hidden /> Invite for {invite.invite.businessName}
        </p>
      )}
    </AuthShell>
  );
}
