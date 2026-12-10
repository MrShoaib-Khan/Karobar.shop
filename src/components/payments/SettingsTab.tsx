"use client";

import { Banknote, CreditCard, Landmark, Smartphone, type LucideIcon } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";

import { Badge, Button, Card, CardBody, CardFooter, CardHeader, Checkbox, ErrorState, Field, SkeletonText, TextInput, Textarea, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { displayPhone } from "@/services/orders/format";
import type { PaymentSettingsDTO } from "@/types/payments";
import { formatIban } from "@/validators/payments";

import { fieldErr, FormAlert } from "../settings/formBits";

import { usePaymentSettings, useSavePaymentSettings } from "./hooks";

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="flex h-11 w-14 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
    >
      <span className={cn("relative inline-flex h-7 w-12 items-center rounded-full transition", checked ? "bg-emerald-500" : "bg-slate-300")}>
        <span className={cn("absolute h-5 w-5 rounded-full bg-white shadow transition", checked ? "left-6" : "left-1")} />
      </span>
    </button>
  );
}

function Method({ icon: Icon, title, description, enabled, onToggle, badge, children }: { icon: LucideIcon; title: string; description: string; enabled: boolean; onToggle: (v: boolean) => void; badge?: ReactNode; children?: ReactNode }) {
  return (
    <section className={cn("rounded-2xl border p-4 transition", enabled ? "border-emerald-200 bg-emerald-50/30" : "border-slate-200")}>
      <div className="flex items-start gap-3">
        <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", enabled ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500")}>
          <Icon size={20} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="flex flex-wrap items-center gap-2 text-[15px] font-bold text-slate-900">
            {title} {badge}
          </h3>
          <p className="text-sm text-slate-500">{description}</p>
        </div>
        <Switch checked={enabled} onChange={onToggle} label={`Accept ${title}`} />
      </div>
      {enabled && children && <div className="mt-4 space-y-4 border-t border-emerald-100 pt-4">{children}</div>}
    </section>
  );
}

type Form = Omit<PaymentSettingsDTO, "gateways">;

function toForm(s: PaymentSettingsDTO): Form {
  const { gateways: _g, ...rest } = s; // eslint-disable-line @typescript-eslint/no-unused-vars
  return {
    ...rest,
    jazzcash: { ...rest.jazzcash, accountNumber: rest.jazzcash.accountNumber ? displayPhone(rest.jazzcash.accountNumber) : null },
    easypaisa: { ...rest.easypaisa, accountNumber: rest.easypaisa.accountNumber ? displayPhone(rest.easypaisa.accountNumber) : null },
    bankTransfer: { ...rest.bankTransfer, iban: rest.bankTransfer.iban ? formatIban(rest.bankTransfer.iban) : null },
  };
}

function SettingsForm({ initial }: { initial: PaymentSettingsDTO }) {
  const toast = useToast();
  const save = useSavePaymentSettings();
  const [form, setForm] = useState<Form>(() => toForm(initial));
  const g = initial.gateways;
  const err = (f: string) => fieldErr(save.error, f);

  const setWallet = (key: "jazzcash" | "easypaisa", patch: Partial<Form["jazzcash"]>) => setForm((f) => ({ ...f, [key]: { ...f[key], ...patch } }));
  const setBank = (patch: Partial<Form["bankTransfer"]>) => setForm((f) => ({ ...f, bankTransfer: { ...f.bankTransfer, ...patch } }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(form, {
      onSuccess: (s) => {
        setForm(toForm(s));
        toast.success("Payment settings saved");
      },
    });
  };

  const wallet = (key: "jazzcash" | "easypaisa", name: string) => {
    const w = form[key];
    const gw = g[key];
    return (
      <Method
        icon={Smartphone}
        title={name}
        description={`Customers send money to your ${name} account and upload a screenshot.`}
        enabled={w.enabled}
        onToggle={(enabled) => setWallet(key, { enabled })}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Account title" required={!w.useGateway} error={err(`${key}.accountTitle`)}>
            <TextInput value={w.accountTitle ?? ""} onChange={(e) => setWallet(key, { accountTitle: e.target.value })} placeholder="Name on the account" maxLength={100} />
          </Field>
          <Field label={`${name} number`} required={!w.useGateway} error={err(`${key}.accountNumber`)}>
            <TextInput inputMode="tel" value={w.accountNumber ?? ""} onChange={(e) => setWallet(key, { accountNumber: e.target.value })} placeholder="0300 1234567" maxLength={20} />
          </Field>
        </div>
        <Checkbox
          checked={w.useGateway}
          disabled={gw === "off"}
          onChange={(e) => setWallet(key, { useGateway: e.target.checked })}
          label={
            <span className="flex flex-wrap items-center gap-2">
              Also offer one-tap online payment
              {gw === "test" && <Badge tone="violet">Test mode</Badge>}
              {gw === "off" && <Badge tone="gray">Not available yet</Badge>}
            </span>
          }
          description={gw === "off" ? `Online ${name} checkout isn't switched on for Karobar yet. Manual transfers still work.` : "The customer pays inside the app and the order is marked paid automatically."}
        />
      </Method>
    );
  };

  return (
    <Card>
      <form onSubmit={submit} noValidate>
        <CardHeader title="How customers can pay" description="Shown on your payment link and used by your AI agent." />
        <CardBody className="space-y-3">
          <Method icon={Banknote} title="Cash on delivery" description="The rider collects cash; the courier sends it to you later." enabled={form.cod.enabled} onToggle={(enabled) => setForm((f) => ({ ...f, cod: { enabled } }))} />
          {err("cod.enabled") && <p className="text-sm font-medium text-red-600">{err("cod.enabled")}</p>}
          {wallet("jazzcash", "JazzCash")}
          {wallet("easypaisa", "EasyPaisa")}
          <Method icon={Landmark} title="Bank transfer" description="Customers transfer to your bank account (IBFT / Raast) and upload the receipt." enabled={form.bankTransfer.enabled} onToggle={(enabled) => setBank({ enabled })}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Bank name" required error={err("bankTransfer.bankName")}>
                <TextInput value={form.bankTransfer.bankName ?? ""} onChange={(e) => setBank({ bankName: e.target.value })} placeholder="e.g. Meezan Bank" maxLength={100} />
              </Field>
              <Field label="Account title" required error={err("bankTransfer.accountTitle")}>
                <TextInput value={form.bankTransfer.accountTitle ?? ""} onChange={(e) => setBank({ accountTitle: e.target.value })} placeholder="Name on the account" maxLength={100} />
              </Field>
              <Field label="IBAN" required hint="24 characters, starts with PK." error={err("bankTransfer.iban")} className="sm:col-span-2">
                <TextInput value={form.bankTransfer.iban ?? ""} onChange={(e) => setBank({ iban: e.target.value.toUpperCase() })} placeholder="PK36 SCBL 0000 0011 2345 6702" maxLength={34} autoCapitalize="characters" spellCheck={false} />
              </Field>
              <Field label="Account number" hint="Optional, for customers whose bank asks for it." error={err("bankTransfer.accountNumber")}>
                <TextInput value={form.bankTransfer.accountNumber ?? ""} onChange={(e) => setBank({ accountNumber: e.target.value })} maxLength={40} />
              </Field>
            </div>
          </Method>
          {g.card && <Method icon={CreditCard} title="Debit / credit card" description="Card payments through Stripe. Marked paid automatically." enabled={form.card.enabled} onToggle={(enabled) => setForm((f) => ({ ...f, card: { enabled } }))} />}
          <Field label="Note for customers" hint='Shown on the payment page, e.g. "Send the screenshot on WhatsApp too".' error={err("instructions")} className="pt-2">
            <Textarea rows={2} value={form.instructions ?? ""} onChange={(e) => setForm((f) => ({ ...f, instructions: e.target.value }))} maxLength={300} />
          </Field>
          <FormAlert error={save.error} fields={["cod.enabled", "jazzcash.accountTitle", "jazzcash.accountNumber", "easypaisa.accountTitle", "easypaisa.accountNumber", "bankTransfer.bankName", "bankTransfer.accountTitle", "bankTransfer.iban", "bankTransfer.accountNumber", "instructions"]} />
        </CardBody>
        <CardFooter>
          <Button type="submit" loading={save.isPending} className="w-full sm:w-auto">
            Save payment settings
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

export default function SettingsTab() {
  const query = usePaymentSettings();
  if (query.isLoading)
    return (
      <Card className="p-5">
        <SkeletonText lines={6} />
      </Card>
    );
  if (!query.data)
    return (
      <Card>
        <ErrorState onRetry={() => void query.refetch()} />
      </Card>
    );
  return <SettingsForm initial={query.data} />;
}
