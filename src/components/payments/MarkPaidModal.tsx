"use client";

import { useState, type FormEvent } from "react";

import { isMethodOffered } from "@/constants/payments";
import { Button, Field, Modal, Select, TextInput, useToast } from "@/components/ui";
import { formatRs } from "@/services/orders/format";
import type { MarkPaidMethod } from "@/validators/payments";

import { fieldErr, FormAlert } from "../settings/formBits";

import { useMarkPaid } from "./hooks";

const ALL_METHODS: { value: MarkPaidMethod; label: string }[] = [
  { value: "cash", label: "Cash (in hand)" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "jazzcash", label: "JazzCash" },
  { value: "easypaisa", label: "EasyPaisa" },
];
const METHODS = ALL_METHODS.filter((m) => isMethodOffered(m.value));

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 8);

/** "Mark as paid" for money the seller already has (cash, or a transfer they checked themselves). */
export default function MarkPaidModal({ orderId, orderNumber, due, onClose }: { orderId: string; orderNumber: string; due: number; onClose: () => void }) {
  const toast = useToast();
  const mark = useMarkPaid(orderId);
  const [amount, setAmount] = useState(due > 0 ? String(due) : "");
  const [method, setMethod] = useState<MarkPaidMethod>("cash");
  const [reference, setReference] = useState("");

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    mark.mutate(
      { amount: Number(amount || 0), method, reference: reference.trim() || null },
      {
        onSuccess: (res) => {
          toast.success(res.due > 0 ? `Saved — ${formatRs(res.due)} still due` : "Saved — order is fully paid");
          onClose();
        },
      }
    );
  };

  return (
    <Modal
      open
      onClose={onClose}
      dismissible={!mark.isPending}
      size="sm"
      title="Mark as paid"
      description={`Record money you received for ${orderNumber}.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mark.isPending}>
            Cancel
          </Button>
          <Button onClick={() => submit()} loading={mark.isPending} disabled={!amount}>
            Save {amount ? formatRs(Number(amount)) : "payment"}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Amount received" required error={fieldErr(mark.error, "amount")} hint={due > 0 ? `${formatRs(due)} is due on this order.` : undefined}>
          <TextInput inputMode="numeric" prefix="Rs" value={amount ? Number(amount).toLocaleString("en-US") : ""} onChange={(e) => setAmount(digits(e.target.value))} data-autofocus />
        </Field>
        <Field label="How were you paid?" required error={fieldErr(mark.error, "method")}>
          <Select value={method} onChange={(e) => setMethod(e.target.value as MarkPaidMethod)} options={METHODS} />
        </Field>
        <Field label="Reference" hint="Transaction ID, slip number or a short note (optional)." error={fieldErr(mark.error, "reference")}>
          <TextInput value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} placeholder="e.g. TID 4412093" />
        </Field>
        <FormAlert error={mark.error} fields={["amount", "method", "reference"]} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
