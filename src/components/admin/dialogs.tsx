"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { offeredMethods } from "@/constants/payments";
import { fieldErr, FormAlert } from "@/components/settings/formBits";
import { Button, Checkbox, Field, Modal, Select, TextInput, Textarea, useToast } from "@/components/ui";
import { apiPost } from "@/lib/fetcher";
import { BILLING_PAYMENT_METHODS, BILLING_PAYMENT_METHOD_LABELS } from "@/services/billing/labels";

import { formatRs, pkTodayInput, useSellerSearch } from "./lib";
import { SellerAvatar } from "./SellerAvatar";

/** Refreshes every admin query after a change. */
export function useAdminInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["admin"] });
}

/** Generic "POST and close" mutation with toasts. */
export function useAdminAction<B>(url: string | (() => string), success: string, onDone?: () => void) {
  const toast = useToast();
  const invalidate = useAdminInvalidate();
  return useMutation({
    mutationFn: (body: B) => apiPost(typeof url === "function" ? url() : url, body),
    onSuccess: () => {
      toast.success(success);
      void invalidate();
      onDone?.();
    },
  });
}

export function ReasonDialog({
  open,
  onClose,
  title,
  description,
  url,
  confirmLabel,
  success,
  label = "Reason",
  placeholder,
  tone = "primary",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  url: string;
  confirmLabel: string;
  success: string;
  label?: string;
  placeholder?: string;
  tone?: "primary" | "danger";
}) {
  const [reason, setReason] = useState("");
  const m = useAdminAction<{ reason: string }>(url, success, () => {
    setReason("");
    onClose();
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="sm"
      dismissible={!m.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={m.isPending}>
            Cancel
          </Button>
          <Button variant={tone === "danger" ? "danger" : "primary"} loading={m.isPending} onClick={() => m.mutate({ reason })}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label={label} error={fieldErr(m.error, "reason")} required>
          <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={placeholder} maxLength={500} data-autofocus />
        </Field>
        <FormAlert error={m.error} fields={["reason"]} />
      </div>
    </Modal>
  );
}

/** Mark a charge or an invoice paid (method + reference + date; amount for invoices). */
export function PaymentDialog({ open, onClose, url, title, amountDue, askAmount }: { open: boolean; onClose: () => void; url: string; title: string; amountDue: number; askAmount?: boolean }) {
  const [method, setMethod] = useState<string>("jazzcash");
  const [reference, setReference] = useState("");
  const [paidAt, setPaidAt] = useState(pkTodayInput());
  const [amount, setAmount] = useState(String(amountDue));
  const m = useAdminAction<Record<string, unknown>>(url, "Payment recorded", onClose);
  const submit = () => m.mutate({ method, reference: reference || null, paidAt, ...(askAmount ? { amount: Number(amount) } : {}) });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={`${formatRs(amountDue)} due`}
      size="sm"
      dismissible={!m.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={m.isPending}>
            Cancel
          </Button>
          <Button loading={m.isPending} onClick={submit}>
            Mark as paid
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {askAmount && (
          <Field label="Amount received" error={fieldErr(m.error, "amount")} hint="Less than the total records a part payment." required>
            <TextInput inputMode="numeric" prefix="Rs" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />
          </Field>
        )}
        <Field label="Paid by" error={fieldErr(m.error, "method")} required>
          <Select value={method} onChange={(e) => setMethod(e.target.value)} options={offeredMethods(BILLING_PAYMENT_METHODS).map((v) => ({ value: v, label: BILLING_PAYMENT_METHOD_LABELS[v] }))} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Reference" hint="Transaction ID or receipt no." error={fieldErr(m.error, "reference")}>
            <TextInput value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} placeholder="e.g. JC-48213" />
          </Field>
          <Field label="Paid on" error={fieldErr(m.error, "paidAt")}>
            <TextInput type="date" value={paidAt} max={pkTodayInput()} onChange={(e) => setPaidAt(e.target.value)} />
          </Field>
        </div>
        <FormAlert error={m.error} fields={["amount", "method", "reference", "paidAt"]} />
      </div>
    </Modal>
  );
}

function SellerPicker({ value, onChange, error }: { value: { id: string; name: string } | null; onChange: (v: { id: string; name: string } | null) => void; error?: string }) {
  const [q, setQ] = useState("");
  const { data } = useSellerSearch(q.trim(), !value);
  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2">
        <SellerAvatar name={value.name} size="sm" />
        <span className="flex-1 truncate text-sm font-semibold">{value.name}</span>
        <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
          Change
        </Button>
      </div>
    );
  }
  return (
    <Field label="Seller" error={error} required>
      <div>
        <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search business, phone or city" />
        <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
          {(data?.items ?? []).slice(0, 6).map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => onChange({ id: s.id, name: s.businessName })} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-2 text-left hover:bg-slate-50">
                <SellerAvatar name={s.businessName} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-slate-900">{s.businessName}</span>
                  <span className="block truncate text-xs text-slate-500">{[s.fullName, s.city].filter(Boolean).join(" · ")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Field>
  );
}

/** Charge a seller: one-off or every month. */
export function AddChargeDialog({ open, onClose, seller }: { open: boolean; onClose: () => void; seller?: { id: string; name: string } }) {
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(seller ?? null);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState(pkTodayInput(7));
  const [monthly, setMonthly] = useState(false);
  const [notes, setNotes] = useState("");
  const reset = () => {
    setDescription("");
    setAmount("");
    setMonthly(false);
    setNotes("");
    if (!seller) setPicked(null);
    onClose();
  };
  const m = useAdminAction<Record<string, unknown>>("/api/admin/charges", "Charge added", reset);
  const target = seller ?? picked;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={seller ? `Charge ${seller.name}` : "Add a charge"}
      description="Goes on their next invoice, or mark it paid when they pay you directly."
      dismissible={!m.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={m.isPending}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!target} onClick={() => m.mutate({ sellerId: target?.id, description, amount: Number(amount || 0), dueDate, frequency: monthly ? "monthly" : "one_off", notes: notes || null })}>
            Add charge
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {!seller && <SellerPicker value={picked} onChange={setPicked} error={fieldErr(m.error, "sellerId")} />}
        <Field label="What is it for?" error={fieldErr(m.error, "description")} required>
          <TextInput value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Store setup, product photos" maxLength={200} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount" error={fieldErr(m.error, "amount")} required>
            <TextInput inputMode="numeric" prefix="Rs" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} placeholder="2,500" />
          </Field>
          <Field label="Due date" error={fieldErr(m.error, "dueDate")}>
            <TextInput type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        </div>
        <Checkbox checked={monthly} onChange={(e) => setMonthly(e.target.checked)} label="Repeat every month" description="A new charge is added on the same day each month until you stop it." />
        <Field label="Private note" hint="Only admins see this.">
          <TextInput value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
        </Field>
        <FormAlert error={m.error} fields={["sellerId", "description", "amount", "dueDate"]} />
      </div>
    </Modal>
  );
}
