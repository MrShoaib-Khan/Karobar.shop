"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Check, CheckCircle2, ChevronDown, Clock, Copy, CreditCard, ImagePlus, Landmark, Lock, MessageCircle, PackageSearch, Smartphone, TimerOff, Truck, XCircle } from "lucide-react";
import { useParams, useSearchParams } from "next/navigation";
import { useRef, useState, type FormEvent, type ReactNode } from "react";

import { Button, Card, CardBody, Field, Skeleton, SkeletonText, TextInput } from "@/components/ui";
import { cn } from "@/lib/cn";
import { apiGet, apiPost, apiUpload, isApiError } from "@/lib/fetcher";
import { displayPhone, formatDate, formatRs } from "@/services/orders/format";
import type { CheckoutStartDTO, PayMethodDTO, PublicPayDTO } from "@/types/payments";
import { formatIban } from "@/validators/payments";

const MAX_BYTES = 5 * 1024 * 1024;
const digits = (v: string) => v.replace(/\D/g, "").slice(0, 8);
const METHOD_ICON = { bank_transfer: Landmark, jazzcash: Smartphone, easypaisa: Smartphone, stripe: CreditCard } as const;

export function PayPageSkeleton() {
  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-6">
      <Skeleton className="h-10 w-48" />
      <Card className="p-5">
        <SkeletonText lines={4} />
      </Card>
      <Card className="p-5">
        <SkeletonText lines={5} />
      </Card>
    </main>
  );
}

function CopyRow({ label, value, display, mono = true }: { label: string; value: string; display?: string; mono?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</p>
        <p className={cn("break-all text-[15px] font-semibold text-slate-900", mono && "font-mono tracking-tight")}>{display ?? value}</p>
      </div>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          });
        }}
        className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        aria-label={`Copy ${label}`}
      >
        {copied ? <Check size={14} className="text-emerald-600" aria-hidden /> : <Copy size={14} aria-hidden />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function UploadProof({ token, method, due, onDone }: { token: string; method: PayMethodDTO; due: number; onDone: () => void }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [amount, setAmount] = useState(String(due));
  const [reference, setReference] = useState("");
  const [sender, setSender] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const upload = useMutation({
    mutationFn: (form: FormData) => apiUpload<PublicPayDTO>(`/api/pay/${token}/proof`, form),
    onSuccess: (data) => {
      qc.setQueryData(["pay", token], data);
      onDone();
    },
  });

  const pick = (f: File | undefined) => {
    setFileError(null);
    if (!f) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return setFileError("Please choose a JPG, PNG or WEBP image.");
    if (f.size > MAX_BYTES) return setFileError("This image is bigger than 5 MB. Please send a smaller screenshot.");
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!file) return setFileError("Please add the payment screenshot.");
    const form = new FormData();
    form.append("file", file);
    form.append("method", method.method);
    form.append("amount", amount);
    if (reference.trim()) form.append("reference", reference.trim());
    if (sender.trim()) form.append("senderName", sender.trim());
    upload.mutate(form);
  };

  const err = (f: string) => (isApiError(upload.error) ? upload.error.fieldError(f) : undefined);

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <p className="mb-1.5 text-sm font-semibold text-slate-800">
          Payment screenshot <span className="text-red-500">*</span>
        </p>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} aria-label="Payment screenshot" />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className={cn(
            "flex w-full items-center gap-3 rounded-xl border-2 border-dashed p-3 text-left transition",
            fileError ? "border-red-300 bg-red-50/40" : preview ? "border-emerald-300 bg-emerald-50/40" : "border-slate-200 hover:border-emerald-300"
          )}
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- local preview (blob URL)
            <img src={preview} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />
          ) : (
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <ImagePlus size={24} aria-hidden />
            </span>
          )}
          <span className="min-w-0 text-sm">
            <span className="block font-semibold text-slate-900">{file ? file.name : "Add screenshot"}</span>
            <span className="block text-slate-500">{file ? "Tap to change" : "JPG or PNG, up to 5 MB · screenshot yahan lagayein"}</span>
          </span>
        </button>
        {fileError && (
          <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">
            {fileError}
          </p>
        )}
      </div>
      <Field label="Amount you sent" required error={err("amount")}>
        <TextInput inputMode="numeric" prefix="Rs" value={amount ? Number(amount).toLocaleString("en-US") : ""} onChange={(e) => setAmount(digits(e.target.value))} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Transaction ID" hint="Optional (TID / reference no.)" error={err("reference")}>
          <TextInput value={reference} onChange={(e) => setReference(e.target.value)} maxLength={60} autoComplete="off" />
        </Field>
        <Field label="Sent from (name)" hint="Optional" error={err("senderName")}>
          <TextInput value={sender} onChange={(e) => setSender(e.target.value)} maxLength={80} autoComplete="name" />
        </Field>
      </div>
      {upload.error && !err("amount") && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {upload.error.message}
        </p>
      )}
      <Button type="submit" size="lg" fullWidth loading={upload.isPending}>
        Send screenshot
      </Button>
    </form>
  );
}

function ManualMethod({ token, method, due, open, onToggle, canUpload }: { token: string; method: PayMethodDTO; due: number; open: boolean; onToggle: () => void; canUpload: boolean }) {
  const Icon = METHOD_ICON[method.method];
  const [sent, setSent] = useState(false);
  const name = method.method === "bank_transfer" ? "Bank transfer" : method.method === "jazzcash" ? "JazzCash" : "EasyPaisa";
  return (
    <div className={cn("rounded-2xl border bg-white transition", open ? "border-emerald-300 shadow-card" : "border-slate-200")}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 p-4 text-left">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
          <Icon size={20} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-slate-900">{method.method === "bank_transfer" ? "Bank transfer" : `Send to ${name}`}</span>
          <span className="block text-sm text-slate-500">{method.method === "bank_transfer" ? `${method.bankName ?? "Bank"} · then upload the receipt` : "Send money, then upload the screenshot"}</span>
        </span>
        <ChevronDown size={18} className={cn("shrink-0 text-slate-400 transition", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="space-y-4 border-t border-slate-100 px-4 pb-4 pt-2">
          <div className="divide-y divide-slate-100">
            {method.accountTitle && <CopyRow label="Account title" value={method.accountTitle} mono={false} />}
            {method.iban && <CopyRow label="IBAN" value={method.iban} display={formatIban(method.iban)} />}
            {method.bankName && method.method === "bank_transfer" && (
              <div className="py-2.5">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Bank</p>
                <p className="text-[15px] font-semibold text-slate-900">{method.bankName}</p>
              </div>
            )}
            {method.accountNumber && <CopyRow label={method.method === "bank_transfer" ? "Account number" : `${name} number`} value={method.method === "bank_transfer" ? method.accountNumber : displayPhone(method.accountNumber).replace(/\s/g, "")} display={method.method === "bank_transfer" ? undefined : displayPhone(method.accountNumber)} />}
            <CopyRow label="Amount" value={String(due)} display={formatRs(due)} mono={false} />
          </div>
          {sent ? (
            <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-3 text-sm font-medium text-emerald-800">
              <CheckCircle2 size={18} aria-hidden /> Screenshot sent. The shop will confirm soon.
            </p>
          ) : canUpload ? (
            <UploadProof token={token} method={method} due={due} onDone={() => setSent(true)} />
          ) : (
            <p className="rounded-xl bg-amber-50 px-3.5 py-3 text-sm text-amber-900">The shop is still checking your earlier screenshots. Please wait for them first.</p>
          )}
        </div>
      )}
    </div>
  );
}

function OnlineMethod({ token, method }: { token: string; method: PayMethodDTO }) {
  const Icon = METHOD_ICON[method.method];
  const start = useMutation({
    mutationFn: () => apiPost<CheckoutStartDTO>(`/api/pay/${token}/checkout`, { method: method.method }),
    onSuccess: (res) => {
      if (res.redirectUrl) {
        window.location.assign(res.redirectUrl);
        return;
      }
      if (res.formPost) {
        const form = document.createElement("form");
        form.method = "POST";
        form.action = res.formPost.action;
        for (const [k, v] of Object.entries(res.formPost.fields)) {
          const input = document.createElement("input");
          input.type = "hidden";
          input.name = k;
          input.value = v;
          form.appendChild(input);
        }
        document.body.appendChild(form);
        form.submit();
      }
    },
  });
  return (
    <div>
      <button
        type="button"
        onClick={() => start.mutate()}
        disabled={start.isPending || start.isSuccess}
        className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-emerald-300 hover:shadow-card disabled:opacity-70"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
          <Icon size={20} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
            {method.label}
            {method.test && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700">Test</span>}
          </span>
          <span className="block text-sm text-slate-500">{method.method === "stripe" ? "Visa, Mastercard" : "Pay instantly — confirmed automatically"}</span>
        </span>
        <span className="shrink-0 text-sm font-semibold text-emerald-700">{start.isPending || start.isSuccess ? "Opening…" : "Pay"}</span>
      </button>
      {start.error && (
        <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          {start.error.message}
        </p>
      )}
    </div>
  );
}

function StateCard({ icon: Icon, tone, title, children }: { icon: typeof CheckCircle2; tone: "green" | "gray" | "amber"; title: string; children?: ReactNode }) {
  const tones = { green: "bg-emerald-50 text-emerald-600", gray: "bg-slate-100 text-slate-500", amber: "bg-amber-50 text-amber-600" };
  return (
    <Card>
      <CardBody className="flex flex-col items-center px-6 py-8 text-center">
        <span className={cn("mb-3 flex h-16 w-16 items-center justify-center rounded-full", tones[tone])}>
          <Icon size={32} aria-hidden />
        </span>
        <h2 className="text-xl font-extrabold text-slate-900">{title}</h2>
        {children && <div className="mt-1.5 max-w-sm text-sm text-slate-500">{children}</div>}
      </CardBody>
    </Card>
  );
}

function ResultBanner({ result, state }: { result: string | null; state: PublicPayDTO["state"] }) {
  if (!result || state === "paid") return null;
  if (result === "success")
    return (
      <p className="flex items-center gap-2 rounded-2xl bg-blue-50 px-4 py-3 text-sm font-medium text-blue-900">
        <Clock size={18} aria-hidden /> We&apos;re confirming your payment. This page updates in a moment.
      </p>
    );
  return (
    <p className="flex items-center gap-2 rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
      <XCircle size={18} aria-hidden /> {result === "cancelled" ? "Payment cancelled." : "Payment didn't go through."} No money was taken — please try again.
    </p>
  );
}

const waLink = (e164: string | null, text: string) => (e164 ? `https://wa.me/${e164.replace(/^\+/, "")}?text=${encodeURIComponent(text)}` : null);

export default function PayPage() {
  const { token } = useParams<{ token: string }>();
  const sp = useSearchParams();
  const result = sp.get("result");
  const query = useQuery({
    queryKey: ["pay", token],
    queryFn: () => apiGet<PublicPayDTO>(`/api/pay/${token}`),
    retry: false,
    // After a gateway redirect the callback may land a moment later.
    refetchInterval: (q) => (result === "success" && q.state.data?.state === "payable" ? 3000 : false),
  });
  const [openMethod, setOpenMethod] = useState<string | null>(null);

  if (query.isLoading) return <PayPageSkeleton />;
  const d = query.data;
  if (!d) {
    const missing = isApiError(query.error) && query.error.status === 404;
    return (
      <main className="mx-auto max-w-lg px-4 py-10">
        <StateCard icon={Ban} tone="gray" title={missing ? "Link not found" : "Couldn't load this page"}>
          {missing ? "This payment link is not valid. Please ask the shop to send it again." : "Please check your internet connection and try again."}
        </StateCard>
      </main>
    );
  }

  const o = d.order;
  const manual = d.methods.filter((m) => m.kind === "manual");
  const online = d.methods.filter((m) => m.kind === "online");
  const shopWa = waLink(d.shop.phone, `Assalam o Alaikum! About my order ${o.number}:`);

  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 pb-10 pt-5">
      <header className="flex items-center gap-3">
        {d.shop.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- public logo from /api/files
          <img src={d.shop.logoUrl} alt="" className="h-11 w-11 rounded-xl border border-slate-200 bg-white object-cover" />
        ) : (
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-lg font-extrabold text-white">{d.shop.name.charAt(0).toUpperCase()}</span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold text-slate-900">{d.shop.name}</p>
          <p className="flex items-center gap-1 text-xs text-slate-500">
            <Lock size={12} aria-hidden /> Secure payment page
          </p>
        </div>
      </header>

      <ResultBanner result={result} state={d.state} />

      {d.state === "paid" && (
        <StateCard icon={CheckCircle2} tone="green" title="Paid — shukriya!">
          We&apos;ve received {formatRs(o.amountPaid)} for order {o.number}. Nothing more to pay.
        </StateCard>
      )}
      {d.state === "cancelled" && (
        <StateCard icon={Ban} tone="gray" title="Order cancelled">
          Order {o.number} was cancelled, so there&apos;s nothing to pay. Questions? Contact the shop.
        </StateCard>
      )}
      {d.state === "expired" && (
        <StateCard icon={TimerOff} tone="amber" title="This link has expired">
          Please contact {d.shop.name} for a new payment link for order {o.number}.
        </StateCard>
      )}

      {d.state === "payable" && (
        <>
          <Card>
            <CardBody className="py-5">
              <p className="text-sm font-medium text-slate-500">Amount to pay · Order {o.number}</p>
              <p className="mt-1 text-4xl font-extrabold tracking-tight text-slate-900">{formatRs(o.amountDue)}</p>
              {o.amountPaid > 0 && (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                  <Check size={12} aria-hidden /> {formatRs(o.amountPaid)} already received of {formatRs(o.total)}
                </p>
              )}
              {o.customerFirstName && <p className="mt-3 text-sm text-slate-600">Assalam o Alaikum {o.customerFirstName}! Choose how you&apos;d like to pay.</p>}
            </CardBody>
          </Card>

          {o.cashOnDelivery && (
            <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <Truck size={20} aria-hidden />
              </span>
              <div className="text-sm">
                <p className="font-semibold text-slate-900">Cash on delivery</p>
                <p className="text-slate-500">
                  Pay {formatRs(o.amountDue)} to the rider when your parcel arrives.{d.methods.length > 0 ? " Or pay now below." : ""}
                </p>
              </div>
            </div>
          )}

          {d.methods.length > 0 && (
            <section className="space-y-2.5" aria-label="Payment methods">
              {(online.length > 0 || manual.length > 0) && <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-slate-500">{o.cashOnDelivery ? "Pay now" : "Pay with"}</h2>}
              {online.map((m) => (
                <OnlineMethod key={`${m.method}-online`} token={token} method={m} />
              ))}
              {manual.map((m) => (
                <ManualMethod key={`${m.method}-manual`} token={token} method={m} due={o.amountDue} canUpload={d.canUpload} open={openMethod === m.method} onToggle={() => setOpenMethod((cur) => (cur === m.method ? null : m.method))} />
              ))}
            </section>
          )}
          {d.methods.length === 0 && !o.cashOnDelivery && (
            <Card>
              <CardBody className="text-sm text-slate-600">The shop hasn&apos;t added payment details yet. Please contact them to pay.</CardBody>
            </Card>
          )}
          {d.instructions && <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{d.instructions}</p>}
        </>
      )}

      {d.proofs.length > 0 && (
        <Card>
          <CardBody className="space-y-2">
            <h2 className="text-sm font-bold text-slate-900">Your payment screenshots</h2>
            <ul className="divide-y divide-slate-100 text-sm">
              {d.proofs.map((p, i) => (
                <li key={i} className="flex items-start justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">{formatRs(p.amount)}</p>
                    <p className="text-xs text-slate-500">{formatDate(p.submittedAt)}{p.rejectionReason ? ` · ${p.rejectionReason}` : ""}</p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                      p.status === "approved" ? "bg-emerald-50 text-emerald-700" : p.status === "rejected" ? "bg-red-50 text-red-700" : "bg-blue-50 text-blue-700"
                    )}
                  >
                    {p.status === "approved" ? "Approved" : p.status === "rejected" ? "Not accepted" : "Being checked"}
                  </span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}

      <Card>
        <details className="group" open={d.state === "payable" ? undefined : true}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 sm:px-5">
            <span>
              <span className="block text-sm font-bold text-slate-900">Order {o.number}</span>
              <span className="block text-xs text-slate-500">
                {formatDate(o.placedAt)} · {o.items.length} item{o.items.length === 1 ? "" : "s"} · {formatRs(o.total)}
              </span>
            </span>
            <ChevronDown size={18} className="text-slate-400 transition group-open:rotate-180" aria-hidden />
          </summary>
          <div className="space-y-3 border-t border-slate-100 px-4 pb-4 pt-3 sm:px-5">
            <ul className="space-y-2.5">
              {o.items.map((item, i) => (
                <li key={i} className="flex items-center gap-3 text-sm">
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- public product image
                    <img src={item.imageUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-slate-100 object-cover" />
                  ) : (
                    <span className="h-10 w-10 shrink-0 rounded-lg bg-slate-100" aria-hidden />
                  )}
                  <span className="min-w-0 flex-1 text-slate-700">
                    {item.name} <span className="text-slate-400">× {item.quantity}</span>
                  </span>
                  <span className="shrink-0 font-medium tabular-nums text-slate-900">{formatRs(item.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <dl className="space-y-1 border-t border-slate-100 pt-3 text-sm">
              <div className="flex justify-between text-slate-600">
                <dt>Subtotal</dt>
                <dd className="tabular-nums">{formatRs(o.subtotal)}</dd>
              </div>
              {o.shippingFee > 0 && (
                <div className="flex justify-between text-slate-600">
                  <dt>Delivery</dt>
                  <dd className="tabular-nums">{formatRs(o.shippingFee)}</dd>
                </div>
              )}
              {o.codFee > 0 && (
                <div className="flex justify-between text-slate-600">
                  <dt>COD charges</dt>
                  <dd className="tabular-nums">{formatRs(o.codFee)}</dd>
                </div>
              )}
              {o.discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <dt>Discount</dt>
                  <dd className="tabular-nums">− {formatRs(o.discount)}</dd>
                </div>
              )}
              <div className="flex justify-between pt-1 text-base font-bold text-slate-900">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatRs(o.total)}</dd>
              </div>
            </dl>
          </div>
        </details>
      </Card>

      <footer className="space-y-3 pt-2 text-center">
        <a href={d.trackUrl} className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          <PackageSearch size={16} className="text-emerald-600" aria-hidden /> Track order {o.number}
        </a>
        {shopWa && (
          <a href={shopWa} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <MessageCircle size={16} className="text-[#25D366]" aria-hidden /> Questions? WhatsApp {d.shop.name}
          </a>
        )}
        <p className="text-xs text-slate-400">Payments are checked by {d.shop.name} · Powered by Karobar.shop</p>
      </footer>
    </main>
  );
}
