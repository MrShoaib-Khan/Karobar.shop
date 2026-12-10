"use client";

import { ImagePlus, X } from "lucide-react";
import { useRef, useState } from "react";

import { isMethodOffered } from "@/constants/payments";
import { Button, Field, Modal, Select, TextInput, Textarea, useToast } from "@/components/ui";
import { CLAIM_TYPES, CLAIM_TYPE_LABELS, type ClaimType } from "@/constants/claims";
import { isApiError } from "@/lib/fetcher";
import { formatRs } from "@/services/orders/format";
import type { OrderDTO } from "@/types/order";
import type { ClaimDTO, RefundDTO } from "@/types/returns";

import { QtyStepper, Thumb } from "../orders/bits";

import { useCompleteRefund, useCreateClaim, useCreateRefund, useFailRefund, useFileClaim, usePartialCancel, useResolveClaim, uploadEvidence } from "./hooks";
import { REFUND_METHOD_LABELS } from "./labels";

const err = (e: unknown, field: string) => (isApiError(e) ? e.fieldError(field) : undefined);
const msg = (e: unknown, fallback: string) => (isApiError(e) ? e.message : fallback);

function footer(onCancel: () => void, primary: { label: string; onClick: () => void; loading: boolean; danger?: boolean; disabled?: boolean }) {
  return (
    <>
      <Button variant="secondary" onClick={onCancel} disabled={primary.loading}>
        Cancel
      </Button>
      <Button variant={primary.danger ? "danger" : "primary"} onClick={primary.onClick} loading={primary.loading} disabled={primary.disabled}>
        {primary.label}
      </Button>
    </>
  );
}

const amountValue = (v: string) => (v.trim() === "" ? NaN : Number(v.replace(/[,\s]/g, "")));

// ---------------------------------------------------------------------------
// Refunds
// ---------------------------------------------------------------------------

/** Record a refund for an order (full or partial). */
export function RefundModal({ order, refundable, onClose }: { order: OrderDTO; refundable: number; onClose: () => void }) {
  const toast = useToast();
  const create = useCreateRefund();
  const prepaid = order.paymentMethod !== "cod";
  const [amount, setAmount] = useState(String(refundable));
  const [method, setMethod] = useState<string>(prepaid ? "original" : "jazzcash");
  const [reason, setReason] = useState("");
  const [title, setTitle] = useState("");
  const [account, setAccount] = useState("");
  const [bank, setBank] = useState("");
  const wallet = ["jazzcash", "easypaisa", "bank_transfer"].includes(method);

  const submit = () =>
    create.mutate(
      {
        orderId: order.id,
        amount: amountValue(amount),
        method: method as "original",
        reason,
        destination: wallet ? { accountTitle: title || undefined, accountNumber: account || undefined, bankName: bank || undefined } : undefined,
      },
      { onSuccess: () => (toast.success("Refund recorded — mark it paid once you send the money"), onClose()), onError: (e) => toast.error(msg(e, "Couldn't record the refund")) }
    );

  const methods = [
    ...(prepaid ? [{ value: "original", label: `Back to ${order.paymentMethod === "stripe" ? "card" : REFUND_METHOD_LABELS[order.paymentMethod as keyof typeof REFUND_METHOD_LABELS] ?? "original method"} (original payment)` }] : []),
    { value: "jazzcash", label: "JazzCash" },
    { value: "easypaisa", label: "EasyPaisa" },
    { value: "bank_transfer", label: "Bank transfer" },
    { value: "cash", label: "Cash" },
    { value: "store_credit", label: "Store credit" },
  ].filter((m) => isMethodOffered(m.value));

  return (
    <Modal
      open
      onClose={onClose}
      title={`Refund ${order.orderNumber}`}
      description={`Up to ${formatRs(refundable)} can be refunded. You send the money yourself, then mark it paid with the reference.`}
      footer={footer(onClose, { label: "Record refund", onClick: submit, loading: create.isPending })}
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount (Rs)" required error={err(create.error, "amount")}>
            <TextInput inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field label="Pay by" required error={err(create.error, "method")}>
            <Select value={method} onChange={(e) => setMethod(e.target.value)} options={methods} />
          </Field>
        </div>
        <Field label="Reason" required error={err(create.error, "reason")} hint="Shown in your records, e.g. “Damaged item”">
          <TextInput value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
        </Field>
        {wallet && (
          <div className="grid gap-4 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
            <Field label="Account name">
              <TextInput value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label={method === "bank_transfer" ? "Account / IBAN" : "Wallet number"}>
              <TextInput value={account} onChange={(e) => setAccount(e.target.value)} inputMode={method === "bank_transfer" ? "text" : "tel"} />
            </Field>
            {method === "bank_transfer" && (
              <Field label="Bank" className="sm:col-span-2">
                <TextInput value={bank} onChange={(e) => setBank(e.target.value)} />
              </Field>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Seller sent the money: enter the wallet / bank reference. */
export function PayRefundModal({ refund, onClose }: { refund: RefundDTO; onClose: () => void }) {
  const toast = useToast();
  const complete = useCompleteRefund();
  const [reference, setReference] = useState("");
  const dest = refund.destination;
  return (
    <Modal
      open
      onClose={onClose}
      title={`Mark ${formatRs(refund.amount)} as paid?`}
      description={`Send the money by ${REFUND_METHOD_LABELS[refund.method]}${refund.toOriginalMethod ? " (the customer's original payment method)" : ""}, then enter the transaction ID. The customer gets an SMS.`}
      footer={footer(onClose, {
        label: "Mark as paid",
        loading: complete.isPending,
        onClick: () =>
          complete.mutate(
            { id: refund.id, reference },
            { onSuccess: () => (toast.success("Refund marked as paid"), onClose()), onError: (e) => toast.error(msg(e, "Couldn't update the refund")) }
          ),
      })}
    >
      <div className="space-y-4">
        {dest && (dest.accountNumber || dest.accountTitle) && (
          <dl className="rounded-xl bg-slate-50 px-3 py-2 text-sm">
            {dest.accountTitle && (
              <div className="flex justify-between gap-3 py-1">
                <dt className="text-slate-500">Name</dt>
                <dd className="font-semibold text-slate-900">{dest.accountTitle}</dd>
              </div>
            )}
            {dest.accountNumber && (
              <div className="flex justify-between gap-3 py-1">
                <dt className="text-slate-500">Account</dt>
                <dd className="break-all font-mono font-semibold text-slate-900">{dest.accountNumber}</dd>
              </div>
            )}
            {dest.bankName && (
              <div className="flex justify-between gap-3 py-1">
                <dt className="text-slate-500">Bank</dt>
                <dd className="font-semibold text-slate-900">{dest.bankName}</dd>
              </div>
            )}
          </dl>
        )}
        <Field label="Transaction ID / reference" required error={err(complete.error, "reference")}>
          <TextInput value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. 0123456789" data-autofocus />
        </Field>
      </div>
    </Modal>
  );
}

export function FailRefundModal({ refund, onClose }: { refund: RefundDTO; onClose: () => void }) {
  const toast = useToast();
  const fail = useFailRefund();
  const [reason, setReason] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Payment didn't go through?"
      description="The refund is marked failed. You can record a new one with the right details."
      footer={footer(onClose, {
        label: "Mark as failed",
        danger: true,
        loading: fail.isPending,
        onClick: () => fail.mutate({ id: refund.id, reason }, { onSuccess: () => (toast.success("Refund marked as failed"), onClose()), onError: (e) => toast.error(msg(e, "Couldn't update the refund")) }),
      })}
    >
      <Field label="What went wrong?" required error={err(fail.error, "reason")}>
        <TextInput value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Wrong wallet number" />
      </Field>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Partial cancellation
// ---------------------------------------------------------------------------

export function PartialCancelModal({ order, onClose }: { order: OrderDTO; onClose: () => void }) {
  const toast = useToast();
  const cancel = usePartialCancel(order.id);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const chosen = Object.entries(qty).filter(([, n]) => n > 0);
  const reduce = order.items.reduce((s, i) => s + (qty[i.id] ?? 0) * i.unitPrice, 0);
  const prepaid = order.paymentMethod !== "cod" && order.amountPaid > 0;

  return (
    <Modal
      open
      onClose={onClose}
      title="Cancel some items"
      description="The items go back into stock and the order total goes down."
      footer={footer(onClose, {
        label: chosen.length ? `Cancel items (−${formatRs(reduce)})` : "Cancel items",
        danger: true,
        disabled: !chosen.length,
        loading: cancel.isPending,
        onClick: () =>
          cancel.mutate(
            { items: chosen.map(([orderItemId, quantity]) => ({ orderItemId, quantity })), reason: reason || undefined },
            {
              onSuccess: (r) => (toast.success(r.refund ? `Items cancelled — refund of ${formatRs(r.refund.amount)} recorded` : "Items cancelled"), onClose()),
              onError: (e) => toast.error(msg(e, "Couldn't cancel the items")),
            }
          ),
      })}
    >
      <div className="space-y-4">
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {order.items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <Thumb src={item.imageUrl} alt="" size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900">{item.name}</p>
                <p className="text-xs text-slate-500">
                  {item.quantity} ordered · {formatRs(item.unitPrice)} each
                </p>
              </div>
              <QtyStepper label={`Cancel how many ${item.name}`} value={qty[item.id] ?? 0} min={0} max={item.quantity} onChange={(n) => setQty((q) => ({ ...q, [item.id]: n }))} />
            </li>
          ))}
        </ul>
        {prepaid && reduce > 0 && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">The customer paid in advance — a refund of the difference is recorded for you to pay.</p>}
        <Field label="Reason" hint="Optional — e.g. size not available">
          <TextInput value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
        </Field>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Claims
// ---------------------------------------------------------------------------

/** Photos picker that uploads straight away (private files) and returns ids. */
export function EvidencePicker({ value, onChange, max = 5 }: { value: { id: string; url: string }[]; onChange: (v: { id: string; url: string }[]) => void; max?: number }) {
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    const list = [...files].slice(0, max - value.length);
    setBusy(true);
    try {
      onChange([...value, ...(await uploadEvidence(list))]);
    } catch (e) {
      toast.error(msg(e, "Couldn't upload the photo"));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="flex flex-wrap gap-2">
      {value.map((p) => (
        <span key={p.id} className="relative">
          <Thumb src={p.url} alt="Evidence photo" size={64} />
          <button type="button" aria-label="Remove photo" className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-white" onClick={() => onChange(value.filter((x) => x.id !== p.id))}>
            <X size={14} />
          </button>
        </span>
      ))}
      {value.length < max && (
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className="flex h-16 w-16 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 text-xs font-semibold text-slate-500 hover:border-emerald-400 hover:text-emerald-700"
        >
          <ImagePlus size={18} aria-hidden />
          {busy ? "…" : "Add"}
        </button>
      )}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => void pick(e.target.files)} />
    </div>
  );
}

export function NewClaimModal({ order, returnRequestId, defaultType, onClose }: { order: OrderDTO; returnRequestId?: string; defaultType?: ClaimType; onClose: () => void }) {
  const toast = useToast();
  const create = useCreateClaim();
  const delivered = Boolean(order.deliveredAt);
  const [type, setType] = useState<ClaimType>(defaultType ?? (delivered ? "delivered_not_received" : "lost_in_transit"));
  const [value, setValue] = useState(String(order.subtotal));
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<{ id: string; url: string }[]>([]);
  const options = CLAIM_TYPES.filter((t) => (delivered ? t !== "lost_in_transit" : t !== "delivered_not_received")).map((t) => ({ value: t, label: CLAIM_TYPE_LABELS[t] }));
  return (
    <Modal
      open
      onClose={onClose}
      title="Report a courier problem"
      description="Opens a claim. Couriers pay back up to the declared value — keep the pickup scan and photos ready."
      footer={footer(onClose, {
        label: "Open claim",
        loading: create.isPending,
        onClick: () =>
          create.mutate(
            { orderId: order.id, type, declaredValue: amountValue(value), description: description || undefined, evidence: photos.map((p) => p.id), returnRequestId },
            { onSuccess: () => (toast.success("Claim opened"), onClose()), onError: (e) => toast.error(msg(e, "Couldn't open the claim")) }
          ),
      })}
    >
      <div className="space-y-4">
        <Field label="What happened?" required error={err(create.error, "type")}>
          <Select value={type} onChange={(e) => setType(e.target.value as ClaimType)} options={options} />
        </Field>
        <Field label="Declared value (Rs)" hint="The value written on the booking" error={err(create.error, "declaredValue")}>
          <TextInput inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
        <Field label="Details">
          <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. No tracking updates for 10 days" />
        </Field>
        <div>
          <p className="mb-2 text-sm font-semibold text-slate-800">Photos / pickup scan</p>
          <EvidencePicker value={photos} onChange={setPhotos} />
        </div>
      </div>
    </Modal>
  );
}

export function FileClaimModal({ claim, onClose }: { claim: ClaimDTO; onClose: () => void }) {
  const toast = useToast();
  const file = useFileClaim();
  const [ref, setRef] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Filed with the courier?"
      description={`${claim.howToFile}. They need: ${claim.proofNeeded}. Usual time: ${claim.timeline}.`}
      footer={footer(onClose, {
        label: "Save",
        loading: file.isPending,
        onClick: () => file.mutate({ id: claim.id, courierReference: ref }, { onSuccess: () => (toast.success("Claim marked as filed"), onClose()), onError: (e) => toast.error(msg(e, "Couldn't save")) }),
      })}
    >
      <Field label="Courier's claim / complaint number" required error={err(file.error, "courierReference")}>
        <TextInput value={ref} onChange={(e) => setRef(e.target.value)} data-autofocus />
      </Field>
    </Modal>
  );
}

export function ResolveClaimModal({ claim, onClose }: { claim: ClaimDTO; onClose: () => void }) {
  const toast = useToast();
  const resolve = useResolveClaim();
  const [outcome, setOutcome] = useState<"reimbursed" | "rejected">("reimbursed");
  const [amount, setAmount] = useState(String(claim.declaredValue));
  const [reason, setReason] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="What did the courier decide?"
      footer={footer(onClose, {
        label: "Save decision",
        loading: resolve.isPending,
        onClick: () =>
          resolve.mutate(
            { id: claim.id, outcome, amount: outcome === "reimbursed" ? amountValue(amount) : undefined, reason: outcome === "rejected" ? reason : undefined },
            { onSuccess: () => (toast.success(outcome === "reimbursed" ? "Reimbursement recorded" : "Claim closed"), onClose()), onError: (e) => toast.error(msg(e, "Couldn't save")) }
          ),
      })}
    >
      <div className="space-y-4">
        <Field label="Decision">
          <Select
            value={outcome}
            onChange={(e) => setOutcome(e.target.value as "reimbursed" | "rejected")}
            options={[
              { value: "reimbursed", label: "They paid us back" },
              { value: "rejected", label: "They rejected the claim" },
            ]}
          />
        </Field>
        {outcome === "reimbursed" ? (
          <Field label="Amount received (Rs)" hint={`At most the declared value, ${formatRs(claim.declaredValue)}`} error={err(resolve.error, "amount")}>
            <TextInput inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
        ) : (
          <Field label="Courier's reason" required error={err(resolve.error, "reason")}>
            <TextInput value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
      </div>
    </Modal>
  );
}
