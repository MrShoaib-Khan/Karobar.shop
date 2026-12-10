"use client";

import { useState } from "react";

import { Button, Checkbox, ErrorState, Field, Select, SkeletonText, Textarea, TextInput, useToast } from "@/components/ui";
import type { ReturnReason, ReturnShippingPayer } from "@/constants/returns";
import type { PrepaidRuleLevel } from "@/constants/risk";
import { isApiError } from "@/lib/fetcher";
import type { ReturnPolicyDTO, ReturnRefundMethod } from "@/types/returns";

import { usePolicy, useSavePolicy } from "./hooks";
import { POLICY_REASONS, RETURN_REASON_LABELS } from "./labels";

export default function PolicyForm() {
  const q = usePolicy();
  if (q.isLoading) return <SkeletonText lines={8} />;
  if (q.error || !q.data) return <ErrorState onRetry={() => void q.refetch()} />;
  return <PolicyFields policy={q.data} key={q.data.updatedAt ?? "default"} />;
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-b border-slate-100 pb-5 last:border-0 last:pb-0">
      <div>
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function PolicyFields({ policy }: { policy: ReturnPolicyDTO }) {
  const toast = useToast();
  const save = useSavePolicy();
  const [form, setForm] = useState(policy);
  const [days, setDays] = useState(String(policy.windowDays));
  const set = <K extends keyof ReturnPolicyDTO>(key: K, value: ReturnPolicyDTO[K]) => setForm((f) => ({ ...f, [key]: value }));
  const toggleReason = (r: ReturnReason) => set("allowedReasons", form.allowedReasons.includes(r) ? form.allowedReasons.filter((x) => x !== r) : [...form.allowedReasons, r]);
  const fieldError = (name: string) => (isApiError(save.error) ? save.error.fieldError(name) : undefined);

  const submit = () =>
    save.mutate(
      {
        enabled: form.enabled,
        windowDays: Number(days),
        allowedReasons: form.allowedReasons,
        requirePhotoProof: form.requirePhotoProof,
        returnShippingPaidBy: form.returnShippingPaidBy,
        refundMethod: form.refundMethod,
        allowExchange: form.allowExchange,
        policyText: form.policyText,
        prepaidRiskLevel: form.prepaidRiskLevel,
      },
      { onSuccess: () => toast.success("Return policy saved"), onError: (e) => toast.error(isApiError(e) ? e.message : "Couldn't save the policy") }
    );

  return (
    <form
      className="max-w-2xl space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Section title="Returns" hint="Customers ask for returns from their order tracking link.">
        <Checkbox label="Accept return requests online" description="Turn off to ask customers to message you instead." checked={form.enabled} onChange={(e) => set("enabled", e.target.checked)} />
        <Field label="Return window (days after delivery)" required error={fieldError("windowDays")} className="max-w-xs">
          <TextInput inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} />
        </Field>
      </Section>

      <Section title="Reasons customers can choose" hint="At least one.">
        <div className="grid gap-x-4 sm:grid-cols-2">
          {POLICY_REASONS.map((r) => (
            <Checkbox key={r} label={RETURN_REASON_LABELS[r]} checked={form.allowedReasons.includes(r)} onChange={() => toggleReason(r)} />
          ))}
        </div>
        {fieldError("allowedReasons") && <p className="text-sm text-red-600">{fieldError("allowedReasons")}</p>}
        <Checkbox
          label="Photo proof required"
          description="Customers must add at least one photo (not needed for a missing item)."
          checked={form.requirePhotoProof}
          onChange={(e) => set("requirePhotoProof", e.target.checked)}
        />
        <Checkbox label="Allow exchanges" description="Customer can ask for a different size or item instead of money." checked={form.allowExchange} onChange={(e) => set("allowExchange", e.target.checked)} />
      </Section>

      <Section title="Money">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Who pays return delivery?" hint={form.returnShippingPaidBy === "depends_on_reason" ? "You pay for wrong, damaged or missing items; the customer pays otherwise." : undefined}>
            <Select
              value={form.returnShippingPaidBy}
              onChange={(e) => set("returnShippingPaidBy", e.target.value as ReturnShippingPayer)}
              options={[
                { value: "depends_on_reason", label: "Depends on the reason" },
                { value: "seller", label: "Always me (the seller)" },
                { value: "customer", label: "Always the customer" },
              ]}
            />
          </Field>
          <Field label="How refunds are paid" hint={form.refundMethod === "original_payment" ? "Cash-on-delivery orders: to the customer's JazzCash, EasyPaisa or bank." : undefined}>
            <Select
              value={form.refundMethod}
              onChange={(e) => set("refundMethod", e.target.value as ReturnRefundMethod)}
              options={[
                { value: "original_payment", label: "Same way they paid" },
                { value: "store_credit", label: "Store credit" },
                { value: "manual", label: "I decide each time" },
              ]}
            />
          </Field>
        </div>
        <p className="text-xs text-slate-500">Wrong or damaged items are always re-sent at your cost. Couriers never refund customers — you pay refunds and mark them paid here.</p>
      </Section>

      <Section title="Risky customers" hint="Scores come from refused parcels, cancellations, returns and fake orders.">
        <Field label="Ask for advance payment (no cash on delivery) from">
          <Select
            value={form.prepaidRiskLevel}
            onChange={(e) => set("prepaidRiskLevel", e.target.value as PrepaidRuleLevel)}
            options={[
              { value: "off", label: "Nobody — always allow COD" },
              { value: "high", label: "High-risk customers" },
              { value: "medium", label: "Medium and high-risk customers" },
            ]}
          />
        </Field>
      </Section>

      <Section title="Policy text" hint="Shown to customers on the tracking page. Optional.">
        <Textarea rows={3} value={form.policyText} maxLength={2000} onChange={(e) => set("policyText", e.target.value)} placeholder="e.g. Items must be unused with tags. Sale items can't be returned." />
      </Section>

      <div className="flex justify-end">
        <Button type="submit" loading={save.isPending} className="w-full sm:w-auto">
          Save policy
        </Button>
      </div>
    </form>
  );
}
