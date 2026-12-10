"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, Circle, Copy, ExternalLink, ImagePlus, MapPin, MessageCircle, PackageX, RotateCcw, SearchX, ShieldCheck, Truck, Wallet, X } from "lucide-react";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { isMethodOffered } from "@/constants/payments";
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Select, SkeletonText, TextInput, Textarea, useToast } from "@/components/ui";
import { apiGet, apiPost, apiUpload, isApiError } from "@/lib/fetcher";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime, formatRs } from "@/services/orders/format";
import type { TrackDTO, TrackRequestDTO, TrackStepDTO } from "@/types/returns";

import { QtyStepper, Thumb } from "../orders/bits";

const key = (token: string) => ["track", token] as const;
const msg = (e: unknown, fallback: string) => (isApiError(e) ? e.message : fallback);
const fieldErr = (e: unknown, f: string) => (isApiError(e) ? e.fieldError(f) : undefined);

export default function TrackPage() {
  const { token } = useParams<{ token: string }>();
  const q = useQuery({ queryKey: key(token), queryFn: () => apiGet<TrackDTO>(`/api/track/${token}`), retry: false });

  return (
    <div className="min-h-dvh bg-surface pb-10">
      <div className="mx-auto w-full max-w-xl px-3 pt-4 sm:px-5 sm:pt-8">
        {q.isLoading ? (
          <Card className="p-5">
            <SkeletonText lines={8} />
          </Card>
        ) : q.error || !q.data ? (
          <Card>
            {isApiError(q.error) && q.error.status === 404 ? (
              <EmptyState icon={SearchX} title="Order not found" description="Please check the link the seller sent you. / Link dobara check karein." />
            ) : (
              <ErrorState onRetry={() => void q.refetch()} />
            )}
          </Card>
        ) : (
          <TrackView data={q.data} token={token} />
        )}
        <p className="mt-6 text-center text-xs text-slate-400">Powered by Karobar.shop</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

type Flow = "return" | "not_received" | null;

function TrackView({ data, token }: { data: TrackDTO; token: string }) {
  const [flow, setFlow] = useState<Flow>(null);
  const [submitted, setSubmitted] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);

  const finish = (text: string) => {
    setFlow(null);
    setSubmitted(text);
    top.current?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="space-y-4" ref={top}>
      <header className="flex items-center gap-3">
        {data.seller.logoUrl ? <Thumb src={data.seller.logoUrl} alt="" size={44} /> : <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-lg font-extrabold text-white">{data.seller.name.charAt(0).toUpperCase()}</span>}
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold text-slate-900">{data.seller.name}</p>
          <p className="text-sm text-slate-500">Order {data.orderNumber}</p>
        </div>
        {data.seller.whatsappUrl && (
          <a href={data.seller.whatsappUrl} target="_blank" rel="noreferrer" aria-label="Message the seller on WhatsApp" className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#25D366] px-3 text-sm font-semibold text-white shadow-sm">
            <MessageCircle size={18} aria-hidden /> <span className="hidden min-[380px]:inline">WhatsApp</span>
          </a>
        )}
      </header>

      {submitted && (
        <div role="status" className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CheckCircle2 size={20} className="mt-0.5 shrink-0" aria-hidden />
          <p>
            <span className="font-semibold">Sent to the seller.</span> {submitted}
          </p>
        </div>
      )}

      <Card>
        <CardBody className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">{data.customerFirstName ? `Hi ${data.customerFirstName}` : "Your order"}</p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">{data.statusTitle}</h1>
            <p className="mt-1 text-sm text-slate-600">{data.statusText}</p>
          </div>
          <Timeline steps={data.steps} />
        </CardBody>
      </Card>

      {data.payment && <PayNowCard payment={data.payment} />}

      {data.courier && <CourierCard courier={data.courier} />}

      {data.requests.length > 0 && <RequestsCard data={data} token={token} />}

      <ReturnsCard data={data} flow={flow} setFlow={setFlow} token={token} onDone={finish} />

      <Card>
        <CardHeader title="Items" />
        <CardBody className="space-y-3">
          <ul className="divide-y divide-slate-100">
            {data.items.map((i) => (
              <li key={i.id} className="flex items-center gap-3 py-2.5 first:pt-0">
                <Thumb src={i.imageUrl} alt="" size={48} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">{i.name}</p>
                  <p className="truncate text-xs text-slate-500">{[i.options, `${i.quantity} × ${formatRs(i.unitPrice)}`].filter(Boolean).join(" · ")}</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex items-baseline justify-between border-t border-slate-100 pt-3">
            <span className="text-sm text-slate-500">{data.paymentLabel}</span>
            <span className="text-base font-bold text-slate-900">{formatRs(data.total)}</span>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="flex items-start gap-3 text-sm">
          <MapPin size={18} className="mt-0.5 shrink-0 text-slate-400" aria-hidden />
          <div>
            <p className="font-semibold text-slate-900">Delivering to</p>
            <p className="text-slate-600">{[data.address.line, data.address.area, data.address.city].filter(Boolean).join(", ")}</p>
            <p className="text-slate-500">{data.phoneMasked}</p>
            <p className="mt-1 text-xs text-slate-400">Address hidden for privacy. Wrong address? Message the seller.</p>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

function Timeline({ steps }: { steps: TrackStepDTO[] }) {
  return (
    <ol className="relative">
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        return (
          <li key={s.key} className="relative flex gap-3 pb-4 last:pb-0">
            {!last && <span className={cn("absolute left-[11px] top-6 h-[calc(100%-1rem)] w-0.5", s.state === "done" ? "bg-emerald-500" : "bg-slate-200")} aria-hidden />}
            <span className="relative z-10 mt-0.5 shrink-0">
              {s.state === "done" ? (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white">
                  <Check size={14} strokeWidth={3} aria-hidden />
                </span>
              ) : s.state === "problem" ? (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-red-500 text-white">
                  <X size={14} strokeWidth={3} aria-hidden />
                </span>
              ) : s.state === "current" ? (
                <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-emerald-500 bg-white">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500" />
                </span>
              ) : (
                <Circle size={24} className="text-slate-300" aria-hidden />
              )}
            </span>
            <div className="min-w-0">
              <p className={cn("text-sm font-semibold", s.state === "upcoming" ? "text-slate-400" : "text-slate-900")}>{s.label}</p>
              <p className="text-xs text-slate-500">
                {s.at ? formatDateTime(s.at) : s.state === "current" ? "Next step" : ""}
                {s.state !== "upcoming" && <span className="italic text-slate-400"> · {s.hint}</span>}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function CourierCard({ courier }: { courier: NonNullable<TrackDTO["courier"]> }) {
  const toast = useToast();
  const [all, setAll] = useState(false);
  const shown = all ? courier.events : courier.events.slice(0, 3);
  return (
    <Card>
      <CardBody className="space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <Truck size={20} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">{courier.name}</p>
            {courier.trackingNumber && <p className="truncate font-mono text-sm text-slate-600">{courier.trackingNumber}</p>}
          </div>
          {courier.trackingNumber && (
            <Button
              variant="secondary"
              size="icon"
              aria-label="Copy tracking number"
              onClick={() => void navigator.clipboard?.writeText(courier.trackingNumber!).then(() => toast.success("Tracking number copied"), () => undefined)}
            >
              <Copy size={16} />
            </Button>
          )}
        </div>

        {shown.length > 0 && (
          <ol className="relative space-y-3 border-t border-slate-100 pt-4 pl-5" aria-label="Courier updates">
            <span className="absolute bottom-1 left-[5px] top-5 w-px bg-slate-200" aria-hidden />
            {shown.map((e, i) => (
              <li key={`${e.at}-${i}`} className="relative">
                <span className={cn("absolute -left-5 top-1 h-[11px] w-[11px] rounded-full border-2 border-white ring-1", i === 0 ? "bg-emerald-600 ring-emerald-300" : "bg-slate-300 ring-slate-200")} aria-hidden />
                <p className={cn("text-sm", i === 0 ? "font-semibold text-slate-900" : "text-slate-700")}>{e.text}</p>
                <p className="text-xs text-slate-500">
                  {formatDateTime(e.at)}
                  {e.location ? ` · ${e.location}` : ""}
                </p>
              </li>
            ))}
          </ol>
        )}
        {courier.events.length > 3 && (
          <button type="button" onClick={() => setAll((v) => !v)} className="-mt-2 min-h-11 text-sm font-semibold text-emerald-700">
            {all ? "Show less" : `Show all ${courier.events.length} updates`}
          </button>
        )}

        {courier.website && !courier.testMode && (
          <a
            href={courier.website}
            target="_blank"
            rel="noreferrer"
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Track on the {courier.name} website <ExternalLink size={14} aria-hidden />
          </a>
        )}
        {courier.trackingNumber && courier.website && !courier.testMode && <p className="-mt-2 text-center text-xs text-slate-500">Use tracking number {courier.trackingNumber} on their site.</p>}
      </CardBody>
    </Card>
  );
}

function PayNowCard({ payment }: { payment: NonNullable<TrackDTO["payment"]> }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
      <Wallet size={20} className="shrink-0 text-amber-700" aria-hidden />
      <p className="min-w-0 flex-1 text-sm text-amber-900">
        <span className="font-semibold">{formatRs(payment.due)} to pay</span>
        <span className="block text-xs">Pay online or send a screenshot of your transfer.</span>
      </p>
      <a href={payment.payUrl} className="inline-flex h-11 items-center justify-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700">
        Pay now
      </a>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Requests already sent
// ---------------------------------------------------------------------------

function RequestsCard({ data, token }: { data: TrackDTO; token: string }) {
  return (
    <Card>
      <CardHeader title="Your requests" />
      <ul className="divide-y divide-slate-100">
        {data.requests.map((r) => (
          <RequestItem key={r.id} r={r} token={token} verified={data.verified} phone={data.phoneMasked} />
        ))}
      </ul>
    </Card>
  );
}

const REQUEST_TONE: Record<string, string> = {
  requested: "bg-amber-50 text-amber-800",
  approved: "bg-emerald-50 text-emerald-800",
  partially_approved: "bg-emerald-50 text-emerald-800",
  received: "bg-blue-50 text-blue-800",
  completed: "bg-emerald-50 text-emerald-800",
  rejected: "bg-slate-100 text-slate-700",
  escalated: "bg-red-50 text-red-800",
  cancelled: "bg-slate-100 text-slate-700",
};

function RequestItem({ r, token, verified, phone }: { r: TrackRequestDTO; token: string; verified: boolean; phone: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [mode, setMode] = useState<"reply" | "escalate" | null>(null);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const send = useMutation({
    mutationFn: () => {
      if (mode === "escalate") return apiPost(`/api/track/${token}/returns/${r.id}/escalate`, { reason: text });
      const form = new FormData();
      form.append("data", JSON.stringify({ text }));
      photos.forEach((p) => form.append("photos", p));
      return apiUpload(`/api/track/${token}/returns/${r.id}/reply`, form);
    },
    onSuccess: () => {
      toast.success(mode === "escalate" ? "Sent to Karobar support" : "Reply sent");
      setMode(null);
      setText("");
      setPhotos([]);
      void qc.invalidateQueries({ queryKey: key(token) });
    },
    onError: (e) => toast.error(msg(e, "Couldn't send. Please try again.")),
  });

  return (
    <li className="space-y-2 px-4 py-3.5 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">{r.reasonLabel}</p>
        <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", REQUEST_TONE[r.status])}>{r.statusLabel}</span>
      </div>
      <p className="text-xs text-slate-500">
        {r.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")} · {formatDate(r.createdAt)}
      </p>
      {r.message && <p className={cn("rounded-xl px-3 py-2 text-sm", r.needsReply ? "bg-amber-50 text-amber-900" : "bg-slate-50 text-slate-700")}>{r.needsReply ? <><span className="font-semibold">Seller asks:</span> {r.message}</> : r.message}</p>}

      {(r.needsReply || r.canEscalate) && !mode && (
        <div className="flex flex-wrap gap-2">
          {r.needsReply && <Button size="md" onClick={() => setMode("reply")}>Reply to seller</Button>}
          {r.canEscalate && (
            <Button variant="ghost" size="md" onClick={() => setMode("escalate")}>
              Not happy? Ask Karobar support
            </Button>
          )}
        </div>
      )}

      {mode && !verified && <PhoneCheck token={token} phone={phone} />}
      {mode && verified && (
        <div className="space-y-3 rounded-xl border border-slate-200 p-3">
          <Field label={mode === "reply" ? "Your reply" : "What went wrong?"} required error={fieldErr(send.error, mode === "reply" ? "text" : "reason")}>
            <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} />
          </Field>
          {mode === "reply" && <PhotoPicker files={photos} onChange={setPhotos} />}
          <div className="flex gap-2 [&>button]:flex-1">
            <Button variant="secondary" onClick={() => setMode(null)} disabled={send.isPending}>
              Cancel
            </Button>
            <Button onClick={() => send.mutate()} loading={send.isPending}>
              Send
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// Return / problem section
// ---------------------------------------------------------------------------

function ReturnsCard({ data, flow, setFlow, token, onDone }: { data: TrackDTO; flow: Flow; setFlow: (f: Flow) => void; token: string; onDone: (text: string) => void }) {
  const r = data.returns;
  const delivered = Boolean(data.deliveredAt);
  if (!delivered && !data.requests.length) {
    if (data.status === "cancelled") return null;
    return (
      <Card>
        <CardBody className="flex items-start gap-3 text-sm text-slate-600">
          <RotateCcw size={18} className="mt-0.5 shrink-0 text-slate-400" aria-hidden />
          <p>
            Something wrong after delivery? You can ask for a return here{data.policy.enabled ? ` within ${data.policy.windowDays} days of delivery` : ""}. / Delivery ke baad koi masla ho to yahan batayein.
          </p>
        </CardBody>
      </Card>
    );
  }
  if (!delivered) return null;

  return (
    <Card>
      <CardHeader title="Problem with your order?" description="Order mein koi masla? Seller ko yahan batayein." />
      <CardBody className="space-y-4">
        {!flow && (
          <>
            {r.canRequest ? (
              <p className="text-sm text-slate-600">
                You can ask for a return until <span className="font-semibold text-slate-900">{formatDate(r.windowEndsAt)}</span>.{data.policy.photoRequired ? " Please keep photos of the item ready." : ""}
              </p>
            ) : (
              r.blockedReason && <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">{r.blockedReason}</p>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              {r.canRequest && (
                <Button size="lg" icon={<RotateCcw size={18} aria-hidden />} onClick={() => setFlow("return")}>
                  Request a return
                </Button>
              )}
              {r.canReportNotReceived && (
                <Button size="lg" variant="secondary" icon={<PackageX size={18} aria-hidden />} onClick={() => setFlow("not_received")}>
                  I didn&apos;t get my parcel
                </Button>
              )}
            </div>
            <PolicySummary data={data} />
          </>
        )}

        {flow && !data.verified && (
          <>
            <PhoneCheck token={token} phone={data.phoneMasked} />
            <Button variant="ghost" fullWidth onClick={() => setFlow(null)}>
              Back
            </Button>
          </>
        )}
        {flow === "return" && data.verified && <ReturnForm data={data} token={token} onCancel={() => setFlow(null)} onDone={onDone} />}
        {flow === "not_received" && data.verified && <NotReceivedForm token={token} onCancel={() => setFlow(null)} onDone={onDone} />}
      </CardBody>
    </Card>
  );
}

function PolicySummary({ data }: { data: TrackDTO }) {
  if (!data.policy.enabled) return null;
  return (
    <details className="group rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-semibold text-slate-800">
        Return policy <span className="text-xs font-medium text-slate-500 group-open:hidden">Show</span>
      </summary>
      <ul className="list-disc space-y-1 pb-2 pl-5">
        <li>Returns within {data.policy.windowDays} days of delivery.</li>
        <li>Reasons: {data.policy.reasons.map((r) => r.label.toLowerCase()).join(", ")}.</li>
        {data.policy.photoRequired && <li>Photos of the item are needed.</li>}
        <li>{data.policy.returnShippingText}</li>
        {data.policy.allowExchange && <li>Exchanges are possible.</li>}
      </ul>
      {data.policy.policyText && <p className="whitespace-pre-wrap pb-2">{data.policy.policyText}</p>}
    </details>
  );
}

/** OTP to the order's phone, so only the customer can send requests. */
function PhoneCheck({ token, phone }: { token: string; phone: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [sent, setSent] = useState<{ sentTo: string; devCode?: string } | null>(null);
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  const send = useMutation({
    mutationFn: () => apiPost<{ sentTo: string; devCode?: string }>(`/api/track/${token}/otp`),
    onSuccess: (d) => {
      setSent(d);
      setWait(45);
    },
    onError: (e) => toast.error(msg(e, "Couldn't send the code")),
  });
  const verify = useMutation({
    mutationFn: () => apiPost(`/api/track/${token}/verify`, { code }),
    onSuccess: () => {
      toast.success("Phone confirmed");
      void qc.invalidateQueries({ queryKey: key(token) });
    },
  });

  return (
    <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
      <div className="flex items-start gap-3">
        <ShieldCheck size={20} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden />
        <div className="text-sm">
          <p className="font-semibold text-slate-900">First, confirm it&apos;s you</p>
          <p className="text-slate-600">We&apos;ll send a 6-digit code by SMS to {phone}, the number on this order.</p>
        </div>
      </div>
      {!sent ? (
        <Button fullWidth size="lg" onClick={() => send.mutate()} loading={send.isPending}>
          Send code
        </Button>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            verify.mutate();
          }}
        >
          <Field label="Code from SMS" error={isApiError(verify.error) ? verify.error.message : undefined} hint={sent.devCode ? `Test code: ${sent.devCode}` : undefined}>
            <TextInput inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="text-center text-lg font-bold tracking-[0.4em]" data-autofocus />
          </Field>
          <Button type="submit" fullWidth size="lg" loading={verify.isPending} disabled={code.length !== 6}>
            Confirm
          </Button>
          <Button variant="ghost" fullWidth disabled={wait > 0 || send.isPending} onClick={() => send.mutate()}>
            {wait > 0 ? `Send again in ${wait}s` : "Send the code again"}
          </Button>
        </form>
      )}
    </div>
  );
}

function PhotoPicker({ files, onChange, required, error }: { files: File[]; onChange: (f: File[]) => void; required?: boolean; error?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold text-slate-800">
        Photos {required ? <span className="text-red-600">*</span> : <span className="font-normal text-slate-500">(optional)</span>} <span className="font-normal text-slate-500">· up to 5</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {urls.map((u, i) => (
          <span key={u} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
            <img src={u} alt={`Photo ${i + 1}`} className="h-20 w-20 rounded-xl border border-slate-200 object-cover" />
            <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => onChange(files.filter((_, j) => j !== i))} className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-white">
              <X size={14} />
            </button>
          </span>
        ))}
        {files.length < 5 && (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className={cn("flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed text-xs font-semibold", error ? "border-red-300 text-red-600" : "border-slate-300 text-slate-500 hover:border-emerald-400 hover:text-emerald-700")}
          >
            <ImagePlus size={20} aria-hidden />
            Add photo
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        hidden
        onChange={(e) => {
          onChange([...files, ...[...(e.target.files ?? [])]].slice(0, 5));
          e.target.value = "";
        }}
      />
    </div>
  );
}

function Choice({ selected, onClick, title, text }: { selected: boolean; onClick: () => void; title: string; text?: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn("flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition", selected ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500" : "border-slate-200 bg-white hover:border-emerald-300")}
    >
      <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2", selected ? "border-emerald-600" : "border-slate-300")}>{selected && <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />}</span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-900">{title}</span>
        {text && <span className="block text-xs text-slate-500">{text}</span>}
      </span>
    </button>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-xs text-white">{n}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

const SELLER_FAULT = ["wrong_item", "damaged", "missing_item", "not_as_described", "quality_issue"];

function ReturnForm({ data, token, onCancel, onDone }: { data: TrackDTO; token: string; onCancel: () => void; onDone: (text: string) => void }) {
  const qc = useQueryClient();
  const returnable = data.items.filter((i) => i.returnableQuantity > 0);
  const [qty, setQty] = useState<Record<string, number>>(returnable.length === 1 ? { [returnable[0].id]: 1 } : {});
  const [reason, setReason] = useState<string>("");
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [resolution, setResolution] = useState<"refund" | "exchange" | "replacement">("refund");
  const [account, setAccount] = useState({ method: "jazzcash", accountTitle: "", accountNumber: "", bankName: "" });
  const needsAccount = data.returns.needsRefundAccount && resolution === "refund";
  const photoRequired = data.policy.photoRequired && reason !== "missing_item";
  const chosen = Object.entries(qty).filter(([, n]) => n > 0);
  const value = returnable.reduce((s, i) => s + (qty[i.id] ?? 0) * i.unitPrice, 0);

  const submit = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append(
        "data",
        JSON.stringify({
          items: chosen.map(([orderItemId, quantity]) => ({ orderItemId, quantity })),
          reason,
          description,
          resolution,
          refundAccount: needsAccount ? { ...account, bankName: account.method === "bank_transfer" ? account.bankName : undefined } : undefined,
        })
      );
      photos.forEach((p) => form.append("photos", p));
      return apiUpload<TrackRequestDTO>(`/api/track/${token}/returns`, form);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: key(token) });
      onDone("The seller will review your request and reply here and by SMS. / Seller jald jawab dega.");
    },
  });
  const e = submit.error;
  const firstItemError = isApiError(e) ? Object.entries(e.errors ?? {}).find(([k]) => k.startsWith("items"))?.[1]?.[0] : undefined;
  const resolutions = [
    { value: "refund" as const, title: "Money back", text: data.returns.needsRefundAccount ? "To your JazzCash or bank account" : "To the way you paid" },
    ...(data.policy.allowExchange ? [{ value: "exchange" as const, title: "Exchange", text: "Different size, colour or item" }] : []),
    ...(data.policy.allowExchange || SELLER_FAULT.includes(reason) ? [{ value: "replacement" as const, title: "Replacement", text: "Send the same item again" }] : []),
  ];

  return (
    <form
      className="space-y-5"
      onSubmit={(ev) => {
        ev.preventDefault();
        submit.mutate();
      }}
    >
      <Step n={1} title="Which items?">
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {data.items.map((i) => (
            <li key={i.id} className={cn("flex flex-wrap items-center gap-3 px-3 py-2.5", i.returnableQuantity === 0 && "opacity-50")}>
              <Thumb src={i.imageUrl} alt="" size={44} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900">{i.name}</p>
                <p className="text-xs text-slate-500">{i.returnableQuantity === 0 ? "Already requested" : `${i.quantity} received${i.options ? ` · ${i.options}` : ""}`}</p>
              </div>
              {i.returnableQuantity > 0 && <QtyStepper label={`How many ${i.name}`} value={qty[i.id] ?? 0} min={0} max={i.returnableQuantity} onChange={(n) => setQty((q) => ({ ...q, [i.id]: n }))} />}
            </li>
          ))}
        </ul>
        {firstItemError && <p className="text-sm text-red-600">{firstItemError}</p>}
      </Step>

      <Step n={2} title="What's wrong?">
        <div className="grid gap-2" role="radiogroup" aria-label="Reason">
          {data.policy.reasons.map((r) => (
            <Choice key={r.value} selected={reason === r.value} onClick={() => setReason(r.value)} title={r.label} />
          ))}
        </div>
        {fieldErr(e, "reason") && <p className="text-sm text-red-600">{fieldErr(e, "reason")}</p>}
        <Field label="Tell the seller more" hint="Optional / ikhtiyari">
          <Textarea rows={3} value={description} onChange={(ev) => setDescription(ev.target.value)} maxLength={1000} placeholder="e.g. The stitching on the sleeve is torn" />
        </Field>
        <PhotoPicker files={photos} onChange={setPhotos} required={photoRequired} error={fieldErr(e, "photos") ?? (isApiError(e) && e.code === "INVALID_IMAGE_TYPE" ? e.message : undefined)} />
      </Step>

      <Step n={3} title="What would you like?">
        <div className="grid gap-2" role="radiogroup" aria-label="What you want">
          {resolutions.map((r) => (
            <Choice key={r.value} selected={resolution === r.value} onClick={() => setResolution(r.value)} title={r.title} text={r.text} />
          ))}
        </div>
        {needsAccount && (
          <div className="space-y-3 rounded-xl bg-slate-50 p-3">
            <p className="text-sm font-semibold text-slate-800">Where should the seller send your money?</p>
            <Field label="Send by">
              <Select
                value={account.method}
                onChange={(ev) => setAccount((a) => ({ ...a, method: ev.target.value }))}
                options={[
                  { value: "jazzcash", label: "JazzCash" },
                  { value: "easypaisa", label: "EasyPaisa" },
                  { value: "bank_transfer", label: "Bank account" },
                ].filter((m) => isMethodOffered(m.value))}
              />
            </Field>
            <Field label="Account name" required error={fieldErr(e, "refundAccount.accountTitle")}>
              <TextInput value={account.accountTitle} onChange={(ev) => setAccount((a) => ({ ...a, accountTitle: ev.target.value }))} autoComplete="name" />
            </Field>
            <Field label={account.method === "bank_transfer" ? "Account number / IBAN" : "Mobile account number"} required error={fieldErr(e, "refundAccount.accountNumber") ?? fieldErr(e, "refundAccount")}>
              <TextInput value={account.accountNumber} inputMode={account.method === "bank_transfer" ? "text" : "tel"} onChange={(ev) => setAccount((a) => ({ ...a, accountNumber: ev.target.value }))} placeholder={account.method === "bank_transfer" ? "PK36 SCBL 0000 0011 2345 6702" : "0300 1234567"} />
            </Field>
            {account.method === "bank_transfer" && (
              <Field label="Bank name" required error={fieldErr(e, "refundAccount.bankName")}>
                <TextInput value={account.bankName} onChange={(ev) => setAccount((a) => ({ ...a, bankName: ev.target.value }))} />
              </Field>
            )}
            <p className="text-xs text-slate-500">Only the seller sees these details. They are stored encrypted.</p>
          </div>
        )}
      </Step>

      {isApiError(e) && !firstItemError && !fieldErr(e, "photos") && !fieldErr(e, "reason") && !Object.keys(e.errors ?? {}).some((k) => k.startsWith("refundAccount")) && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          {e.message}
        </p>
      )}

      <div className="space-y-2">
        {value > 0 && <p className="text-center text-sm text-slate-600">Items worth {formatRs(value)}</p>}
        <Button type="submit" size="lg" fullWidth loading={submit.isPending} disabled={!chosen.length || !reason}>
          Send request
        </Button>
        <Button variant="ghost" fullWidth onClick={onCancel} disabled={submit.isPending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function NotReceivedForm({ token, onCancel, onDone }: { token: string; onCancel: () => void; onDone: (text: string) => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const send = useMutation({
    mutationFn: () => apiPost(`/api/track/${token}/not-received`, { description: text }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: key(token) });
      onDone("The seller will check with the courier and contact you. / Seller courier se pata karega.");
    },
  });
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate();
      }}
    >
      <p className="text-sm text-slate-600">The courier marked this order delivered. If you didn&apos;t get it, tell the seller — they&apos;ll check with the courier.</p>
      <Field label="What happened?" required error={fieldErr(send.error, "description") ?? (isApiError(send.error) && !send.error.errors ? send.error.message : undefined)}>
        <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="e.g. Nobody came to my house, and I didn't get a call" />
      </Field>
      <Button type="submit" size="lg" fullWidth loading={send.isPending} disabled={text.trim().length < 5}>
        Tell the seller
      </Button>
      <Button variant="ghost" fullWidth onClick={onCancel} disabled={send.isPending}>
        Cancel
      </Button>
    </form>
  );
}
