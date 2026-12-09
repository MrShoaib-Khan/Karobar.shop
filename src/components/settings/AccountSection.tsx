"use client";

import { BadgeCheck, Smartphone } from "lucide-react";
import { useState, type FormEvent } from "react";

import { requestCode, type OtpIssued } from "@/components/auth/authClient";
import OtpCodeForm from "@/components/auth/OtpCodeForm";
import { Badge, Button, Card, CardBody, CardFooter, CardHeader, Field, PasswordInput, TextInput, useToast } from "@/components/ui";
import { apiGet, apiPatch, apiPost } from "@/lib/fetcher";
import { formatPhone } from "@/lib/phone";

import { fieldErr, FormAlert } from "./formBits";
import { useSettingsMutation, type SellerSettings } from "./useSettings";

export default function AccountSection({ settings }: { settings: SellerSettings }) {
  return (
    <div className="space-y-4">
      <ProfileCard settings={settings} />
      <PhoneCard settings={settings} />
      <PasswordCard hasPassword={settings.account.hasPassword} />
    </div>
  );
}

function ProfileCard({ settings }: { settings: SellerSettings }) {
  const toast = useToast();
  const [fullName, setFullName] = useState(settings.account.fullName);
  const [email, setEmail] = useState(settings.account.email ?? "");
  const save = useSettingsMutation((body: { fullName: string; email: string }) => apiPatch<SellerSettings>("/api/settings/account", body));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ fullName, email }, { onSuccess: () => toast.success("Account saved") });
  };

  return (
    <Card>
      <form onSubmit={submit} noValidate>
        <CardHeader title="Your details" />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" required error={fieldErr(save.error, "fullName")}>
            <TextInput value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" />
          </Field>
          <Field label="Email" hint="Optional — for invoices and logging in with a password." error={fieldErr(save.error, "email")}>
            <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" />
          </Field>
          <div className="sm:col-span-2">
            <FormAlert error={save.error} fields={["fullName", "email"]} />
          </div>
        </CardBody>
        <CardFooter>
          <Button type="submit" loading={save.isPending} className="w-full sm:w-auto">
            Save details
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

function PhoneCard({ settings }: { settings: SellerSettings }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState("");
  const [issued, setIssued] = useState<OtpIssued | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [sending, setSending] = useState(false);
  const save = useSettingsMutation((body: { phone: string; code: string }) => apiPost<SellerSettings>("/api/settings/phone", body));

  const reset = () => {
    setEditing(false);
    setIssued(null);
    setPhone("");
    setError(null);
  };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSending(true);
    try {
      setIssued(await requestCode(phone, "verify_phone"));
    } catch (err) {
      setError(err);
    } finally {
      setSending(false);
    }
  };

  return (
    <Card>
      <CardHeader title="Login phone number" description="You log in with a code sent to this number." />
      <CardBody>
        {!editing ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-500" aria-hidden>
                <Smartphone size={18} />
              </span>
              <div>
                <p className="font-semibold text-slate-900">{formatPhone(settings.account.phoneNumber)}</p>
                {settings.account.phoneVerified ? (
                  <Badge tone="green" className="mt-0.5">
                    <BadgeCheck size={12} aria-hidden /> Verified
                  </Badge>
                ) : (
                  <Badge tone="amber" className="mt-0.5">
                    Not verified
                  </Badge>
                )}
              </div>
            </div>
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Change number
            </Button>
          </div>
        ) : issued ? (
          <OtpCodeForm
            issued={issued}
            submitLabel="Verify & change number"
            onVerify={async (code) => {
              await save.mutateAsync({ phone: issued.phone, code });
              toast.success("Phone number updated");
              reset();
            }}
            onResend={() => requestCode(issued.phone, "verify_phone")}
            onChangeNumber={() => setIssued(null)}
          />
        ) : (
          <form onSubmit={send} className="space-y-4" noValidate>
            <Field label="New phone number" hint="We'll send a 6-digit code to the new number." error={fieldErr(error, "phone")}>
              <TextInput type="tel" inputMode="tel" autoComplete="tel" placeholder="0300 1234567" value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus />
            </Field>
            <FormAlert error={error} fields={["phone"]} />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" onClick={reset}>
                Cancel
              </Button>
              <Button type="submit" loading={sending}>
                Send code
              </Button>
            </div>
          </form>
        )}
      </CardBody>
    </Card>
  );
}

function PasswordCard({ hasPassword }: { hasPassword: boolean }) {
  const toast = useToast();
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNew] = useState("");
  const save = useSettingsMutation(async (body: { currentPassword?: string; newPassword: string }) => {
    await apiPost("/api/settings/password", body);
    return apiGet<SellerSettings>("/api/settings");
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(hasPassword ? { currentPassword, newPassword } : { newPassword }, {
      onSuccess: () => {
        toast.success(hasPassword ? "Password changed" : "Password set");
        setCurrent("");
        setNew("");
      },
    });
  };

  return (
    <Card>
      <form onSubmit={submit} noValidate>
        <CardHeader
          title={hasPassword ? "Change password" : "Set a password"}
          description={hasPassword ? "You'll need your current password." : "Optional — lets you log in with email or phone + password as well as SMS codes."}
        />
        <CardBody className="space-y-4">
          {hasPassword && (
            <PasswordInput label="Current password" name="current-password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrent(e.target.value)} error={fieldErr(save.error, "currentPassword")} />
          )}
          <PasswordInput
            label="New password"
            name="new-password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNew(e.target.value)}
            error={fieldErr(save.error, "newPassword")}
            showStrength
            hint="At least 8 characters with an uppercase letter, a lowercase letter and a number."
          />
          <FormAlert error={save.error} fields={["currentPassword", "newPassword"]} />
        </CardBody>
        <CardFooter>
          <Button type="submit" loading={save.isPending} className="w-full sm:w-auto">
            {hasPassword ? "Change password" : "Set password"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
