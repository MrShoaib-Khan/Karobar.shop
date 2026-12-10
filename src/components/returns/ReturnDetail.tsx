"use client";

import { ArrowLeft, Check, MessageCircleQuestion, PackageCheck, SearchX, ShieldAlert, Truck, X } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  PageHeader,
  Skeleton,
  SkeletonText,
  StatusBadge,
  TextInput,
  Textarea,
  useToast,
} from "@/components/ui";
import { PAYMENT_METHOD_LABELS } from "@/constants/payments";
import { isApiError } from "@/lib/fetcher";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime, formatRs } from "@/services/orders/format";
import type { OrderDTO } from "@/types/order";
import type { ReturnDetailDTO } from "@/types/returns";

import { QtyStepper, Row, Thumb } from "../orders/bits";
import CartLines from "../orders/CartLines";
import ProductPicker, { type CartLine } from "../orders/ProductPicker";
import { actorLabel } from "../orders/labels";

import { ReturnStatusBadge, RiskBadge, RiskSummary } from "./bits";
import { useApprove, useAskInfo, useEscalate, useReceive, useReject, useReturn } from "./hooks";
import { REFUND_METHOD_LABELS, RESOLUTION_LABELS, SHIPPING_PAYER_LABELS, requestTitle } from "./labels";
import { ClaimRow, RefundRow } from "./lists";
import { NewClaimModal } from "./modals";

const msg = (e: unknown, fallback: string) => (isApiError(e) ? e.message : fallback);
const fieldErr = (e: unknown, field: string) => (isApiError(e) ? e.fieldError(field) : undefined);

export default function ReturnDetail() {
  const { id } = useParams<{ id: string }>();
  const q = useReturn(id);
  if (q.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <Card className="p-5">
          <SkeletonText lines={6} />
        </Card>
      </div>
    );
  }
  if (q.error || !q.data) {
    const missing = isApiError(q.error) && q.error.status === 404;
    return (
      <Card>
        {missing ? (
          <EmptyState icon={SearchX} title="Request not found" action={<ButtonLink href="/dashboard/returns" variant="secondary">Back to returns</ButtonLink>} />
        ) : (
          <ErrorState onRetry={() => void q.refetch()} />
        )}
      </Card>
    );
  }
  return <RequestView r={q.data} />;
}

type Dialog = "approve" | "reject" | "info" | "receive" | "escalate" | "claim" | null;

function RequestView({ r }: { r: ReturnDetailDTO }) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const reviewable = r.status === "requested" || r.status === "escalated";
  const awaitingItem = (r.status === "approved" || r.status === "partially_approved") && r.requiresReturn && !r.receivedAt;
  const closed = ["completed", "rejected", "cancelled"].includes(r.status);

  const primary = reviewable ? (
    <Button icon={<Check size={16} aria-hidden />} onClick={() => setDialog("approve")}>
      Approve
    </Button>
  ) : awaitingItem ? (
    <Button icon={<PackageCheck size={16} aria-hidden />} onClick={() => setDialog("receive")}>
      Item received
    </Button>
  ) : null;

  return (
    <>
      <PageHeader
        backLink={
          <Link href={`/dashboard/returns${r.isDispute ? "?tab=disputes" : ""}`} className="-my-3 inline-flex min-h-11 items-center gap-1 pr-3 font-semibold text-emerald-700 hover:text-emerald-800">
            <ArrowLeft size={16} aria-hidden /> Returns
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            {requestTitle(r)}
            <ReturnStatusBadge status={r.status} waitingForCustomer={r.waitingForCustomer} />
          </span>
        }
        description={`${r.orderNumber} · ${r.customer.name} · asked ${formatDateTime(r.createdAt)}${r.phoneVerified ? " · phone confirmed" : ""}`}
        actions={
          <>
            {reviewable && (
              <Button variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700" icon={<X size={16} aria-hidden />} onClick={() => setDialog("reject")}>
                Reject
              </Button>
            )}
            {reviewable && !r.waitingForCustomer && (
              <Button variant="secondary" icon={<MessageCircleQuestion size={16} aria-hidden />} onClick={() => setDialog("info")}>
                Ask for info
              </Button>
            )}
            {r.isDispute && !closed && !r.claims.some((c) => c.status === "open" || c.status === "filed") && (
              <Button variant="secondary" icon={<Truck size={16} aria-hidden />} onClick={() => setDialog("claim")}>
                Courier claim
              </Button>
            )}
            {!closed && r.status !== "escalated" && (r.isDispute || reviewable) && (
              <Button variant="ghost" icon={<ShieldAlert size={16} aria-hidden />} onClick={() => setDialog("escalate")}>
                Ask Karobar support
              </Button>
            )}
            {primary && <span className="hidden sm:contents">{primary}</span>}
          </>
        }
      />

      {r.escalation && (
        <Banner tone={r.escalation.resolvedAt ? "gray" : "red"} title={r.escalation.resolvedAt ? "Karobar support was asked to help" : "With Karobar support"}>
          {r.escalation.reason}
          {r.escalation.resolution ? ` → ${r.escalation.resolution}` : " We review it and contact you and the customer. You can still approve or reject it yourself."}
        </Banner>
      )}
      {r.isDispute && r.status === "requested" && (
        <Banner tone="amber" title="Customer says the parcel never arrived">
          Ask the courier for proof of delivery (signature / photo). If they can&apos;t show it, open a courier claim and refund or resend.
        </Banner>
      )}

      <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title="What the customer says" action={<Badge tone="gray">Wants: {RESOLUTION_LABELS[r.requestedResolution ?? r.resolution]}</Badge>} />
            <CardBody className="space-y-4">
              {r.description ? <p className="whitespace-pre-wrap break-words text-sm text-slate-800">“{r.description}”</p> : <p className="text-sm text-slate-500">No description.</p>}
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {r.items.map((i) => (
                  <li key={i.orderItemId} className="flex items-center gap-3 px-3 py-2.5">
                    <Thumb src={i.imageUrl} alt="" size={44} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">{i.name}</p>
                      <p className="text-xs text-slate-500">
                        {i.quantity} × {formatRs(i.unitPrice)}
                        {i.approvedQuantity !== null && i.approvedQuantity !== i.quantity ? ` · approved ${i.approvedQuantity}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-bold tabular-nums text-slate-900">{formatRs(i.unitPrice * (i.approvedQuantity ?? i.quantity))}</span>
                  </li>
                ))}
              </ul>
              {r.photos.length > 0 ? (
                <div>
                  <p className="mb-2 text-sm font-semibold text-slate-800">Photos ({r.photos.length})</p>
                  <Photos photos={r.photos} />
                </div>
              ) : (
                !r.isDispute && <p className="text-sm text-slate-500">No photos.</p>
              )}
              {r.infoRequest && (
                <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
                  <p>
                    <span className="font-semibold text-slate-900">You asked:</span> {r.infoRequest.question}
                  </p>
                  {r.infoRequest.answer ? (
                    <>
                      <p>
                        <span className="font-semibold text-slate-900">Customer:</span> {r.infoRequest.answer}
                      </p>
                      {r.infoRequest.photos.length > 0 && <Photos photos={r.infoRequest.photos} />}
                    </>
                  ) : (
                    <p className="text-slate-500">Waiting for the customer to reply on their tracking page…</p>
                  )}
                </div>
              )}
            </CardBody>
          </Card>

          {(r.instructions || r.rejectionReason || r.replacementOrder || r.priceDifference) && (
            <Card>
              <CardHeader title="Decision" />
              <CardBody className="space-y-2 text-sm">
                {r.rejectionReason && (
                  <p>
                    <span className="font-semibold text-slate-900">Rejected:</span> {r.rejectionReason}
                  </p>
                )}
                {r.approvedAmount !== null && r.resolution === "refund" && <Row label="Refund approved">{formatRs(r.approvedAmount)}</Row>}
                {r.replacementOrder && (
                  <Row label={r.resolution === "reship" ? "Replacement order" : "Exchange order"}>
                    <Link href={`/dashboard/orders/${r.replacementOrder.id}`} className="font-semibold text-emerald-700 hover:underline">
                      {r.replacementOrder.orderNumber}
                    </Link>
                    {` · ${r.replacementOrder.total ? `${formatRs(r.replacementOrder.total)} on delivery` : "free"}`}
                  </Row>
                )}
                {r.priceDifference !== null && r.priceDifference !== 0 && (
                  <Row label="Price difference">{r.priceDifference > 0 ? `Customer pays ${formatRs(r.priceDifference)}` : `You refund ${formatRs(-r.priceDifference)}`}</Row>
                )}
                {r.receivedAt && <Row label="Item received">{`${formatDate(r.receivedAt)} · ${r.restockAction === "write_off" ? "written off" : "back in stock"}`}</Row>}
                {r.instructions && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-emerald-900">Told the customer: {r.instructions}</p>}
              </CardBody>
            </Card>
          )}

          {r.refunds.length > 0 && (
            <Card>
              <CardHeader title="Refunds" />
              <ul className="divide-y divide-slate-100">
                {r.refunds.map((x) => (
                  <RefundRow key={x.id} refund={x} showOrder={false} />
                ))}
              </ul>
            </Card>
          )}

          {r.claims.length > 0 && (
            <Card>
              <CardHeader title="Courier claims" />
              <ul className="divide-y divide-slate-100">
                {r.claims.map((c) => (
                  <ClaimRow key={c.id} claim={c} showOrder={false} />
                ))}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader title="History" />
            <CardBody>
              <ol className="space-y-3">
                {[...r.statusHistory].reverse().map((h, i) => (
                  <li key={i} className="flex items-start gap-3 text-sm">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-hidden />
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900">
                        <ReturnStatusBadge status={h.status} /> <span className="text-slate-500">by {actorLabel(h.by)}</span>
                      </p>
                      <p className="text-xs text-slate-500">
                        {formatDateTime(h.at)}
                        {h.note ? ` · ${h.note}` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>
        </div>

        <div className="min-w-0 space-y-4 lg:col-start-3 lg:row-start-1">
          <Card>
            <CardHeader
              title="Order"
              action={
                <Link href={`/dashboard/orders/${r.order.id}`} className="-my-3 -mr-2 inline-flex min-h-11 items-center px-2 text-sm font-semibold text-emerald-700 hover:text-emerald-800">
                  Open order
                </Link>
              }
            />
            <CardBody>
              <dl>
                <Row label="Order">
                  <span className="flex items-center justify-end gap-2">
                    {r.order.orderNumber} <StatusBadge status={r.order.status} />
                  </span>
                </Row>
                <Row label="Payment">{PAYMENT_METHOD_LABELS[r.order.paymentMethod]}</Row>
                <Row label="Order total">{formatRs(r.order.total)}</Row>
                {r.order.amountRefunded > 0 && <Row label="Refunded so far">{formatRs(r.order.amountRefunded)}</Row>}
                {r.order.deliveredAt && <Row label="Delivered">{formatDate(r.order.deliveredAt)}</Row>}
                {r.order.trackingNumber && <Row label="Tracking">{r.order.trackingNumber}</Row>}
                <Row label="Return delivery paid by">{SHIPPING_PAYER_LABELS[r.returnShippingPaidBy]}</Row>
              </dl>
            </CardBody>
          </Card>

          {r.refundAccount && (
            <Card>
              <CardHeader title="Send the refund to" />
              <CardBody>
                <dl>
                  <Row label="Method">{REFUND_METHOD_LABELS[r.refundAccount.method]}</Row>
                  <Row label="Name">{r.refundAccount.accountTitle}</Row>
                  <Row label="Account">
                    <span className="break-all font-mono">{r.refundAccount.accountNumber}</span>
                  </Row>
                  {r.refundAccount.bankName && <Row label="Bank">{r.refundAccount.bankName}</Row>}
                </dl>
              </CardBody>
            </Card>
          )}

          {r.risk && (
            <Card>
              <CardHeader title="Customer risk" action={<RiskBadge risk={r.risk} />} />
              <CardBody>
                <RiskSummary risk={r.risk} compact />
                <Link href={`/dashboard/customers/${r.customer.id}`} className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-emerald-700 hover:underline">
                  View customer
                </Link>
              </CardBody>
            </Card>
          )}
        </div>
      </div>

      {primary && (
        <>
          <div className="h-20 sm:hidden" aria-hidden />
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:hidden">
            <Button size="lg" fullWidth onClick={() => setDialog(reviewable ? "approve" : "receive")}>
              {reviewable ? "Approve" : "Item received"}
            </Button>
          </div>
        </>
      )}

      {dialog === "approve" && <ApproveModal r={r} onClose={() => setDialog(null)} />}
      {dialog === "reject" && <TextActionModal r={r} kind="reject" onClose={() => setDialog(null)} />}
      {dialog === "info" && <TextActionModal r={r} kind="info" onClose={() => setDialog(null)} />}
      {dialog === "escalate" && <TextActionModal r={r} kind="escalate" onClose={() => setDialog(null)} />}
      {dialog === "receive" && <ReceiveModal r={r} onClose={() => setDialog(null)} />}
      {dialog === "claim" && (
        <NewClaimModal
          order={{ id: r.order.id, orderNumber: r.order.orderNumber, deliveredAt: r.order.deliveredAt, subtotal: r.order.total } as OrderDTO}
          returnRequestId={r.id}
          defaultType="delivered_not_received"
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}

function Banner({ tone, title, children }: { tone: "red" | "amber" | "gray"; title: string; children: React.ReactNode }) {
  const styles = { red: "border-red-200 bg-red-50 text-red-900", amber: "border-amber-200 bg-amber-50 text-amber-900", gray: "border-slate-200 bg-white text-slate-700" }[tone];
  return (
    <div className={cn("mb-4 flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm", styles)}>
      <ShieldAlert size={18} className="mt-0.5 shrink-0" aria-hidden />
      <p>
        <span className="font-semibold">{title}.</span> {children}
      </p>
    </div>
  );
}

function Photos({ photos }: { photos: { id: string; url: string }[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {photos.map((p, i) => (
        <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-slate-200 focus-visible:outline-2 focus-visible:outline-emerald-500">
          {/* eslint-disable-next-line @next/next/no-img-element -- private GridFS photos served by /api/files */}
          <img src={p.url} alt={`Customer photo ${i + 1}`} className="h-24 w-24 object-cover sm:h-28 sm:w-28" loading="lazy" />
        </a>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Approve
// ---------------------------------------------------------------------------

type Resolution = "refund" | "reship" | "exchange";

function ApproveModal({ r, onClose }: { r: ReturnDetailDTO; onClose: () => void }) {
  const toast = useToast();
  const approve = useApprove(r.id);
  const wanted = r.requestedResolution === "exchange" ? "exchange" : r.requestedResolution === "reship" ? "reship" : "refund";
  const [resolution, setResolution] = useState<Resolution>(wanted);
  const [qty, setQty] = useState<Record<string, number>>(Object.fromEntries(r.items.map((i) => [i.orderItemId, i.quantity])));
  const approvedValue = r.items.reduce((s, i) => s + i.unitPrice * (qty[i.orderItemId] ?? 0), 0);
  const [amount, setAmount] = useState<string>("");
  const [requiresReturn, setRequiresReturn] = useState(!r.isDispute && r.reason !== "missing_item");
  const [instructions, setInstructions] = useState("");
  const [lines, setLines] = useState<CartLine[]>([]);

  const newTotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const difference = newTotal - approvedValue;
  const refundAmount = amount.trim() === "" ? approvedValue : Number(amount.replace(/[,\s]/g, ""));

  const submit = () =>
    approve.mutate(
      {
        resolution,
        items: r.items.map((i) => ({ orderItemId: i.orderItemId, quantity: qty[i.orderItemId] ?? 0 })),
        amount: resolution === "refund" ? refundAmount : undefined,
        requiresReturn,
        exchangeItems: resolution === "exchange" ? lines.map((l) => ({ productId: l.productId, quantity: l.quantity, variantSelection: l.variantSelection })) : undefined,
        instructions: instructions || undefined,
      },
      { onSuccess: () => (toast.success("Approved — the customer gets an SMS"), onClose()), onError: (e) => toast.error(msg(e, "Couldn't approve")) }
    );

  const options: { value: Resolution; title: string; text: string }[] = [
    { value: "refund", title: "Refund", text: "Full or partial amount" },
    { value: "reship", title: "Replacement", text: "Send the same items again, free" },
    { value: "exchange", title: "Exchange", text: "Send different items" },
  ];

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Approve request"
      description={r.reason === "wrong_item" || r.reason === "damaged" ? "Wrong or damaged items are re-sent at your cost." : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={approve.isPending}>
            Cancel
          </Button>
          <Button onClick={submit} loading={approve.isPending} disabled={resolution === "exchange" && !lines.length}>
            {resolution === "refund" ? `Approve refund of ${formatRs(refundAmount || 0)}` : resolution === "reship" ? "Approve replacement" : "Approve exchange"}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="How to resolve">
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={resolution === o.value}
              onClick={() => setResolution(o.value)}
              className={cn(
                "min-h-11 rounded-xl border px-3 py-2.5 text-left transition",
                resolution === o.value ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500" : "border-slate-200 hover:border-emerald-300"
              )}
            >
              <span className="block text-sm font-bold text-slate-900">{o.title}</span>
              <span className="block text-xs text-slate-500">{o.text}</span>
            </button>
          ))}
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold text-slate-800">Items you accept</p>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {r.items.map((i) => (
              <li key={i.orderItemId} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">{i.name}</p>
                  <p className="text-xs text-slate-500">
                    Asked {i.quantity} · {formatRs(i.unitPrice)} each
                  </p>
                </div>
                <QtyStepper label={`Accept how many ${i.name}`} value={qty[i.orderItemId] ?? 0} min={0} max={i.quantity} onChange={(n) => setQty((q) => ({ ...q, [i.orderItemId]: n }))} />
              </li>
            ))}
          </ul>
        </div>

        {resolution === "refund" && (
          <Field
            label="Refund amount (Rs)"
            hint={`Items' value: ${formatRs(approvedValue)}. Lower it for a partial refund.`}
            error={fieldErr(approve.error, "amount")}
          >
            <TextInput inputMode="numeric" value={amount} placeholder={String(approvedValue)} onChange={(e) => setAmount(e.target.value)} />
          </Field>
        )}

        {resolution === "exchange" && (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-slate-800">Send instead</p>
            {lines.length > 0 && (
              <CartLines
                lines={lines}
                onQty={(key, n) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, quantity: n } : l)))}
                onRemove={(key) => setLines((ls) => ls.filter((l) => l.key !== key))}
              />
            )}
            <ProductPicker
              onAdd={(line) => setLines((ls) => (ls.some((l) => l.key === line.key) ? ls.map((l) => (l.key === line.key ? { ...l, quantity: l.quantity + line.quantity } : l)) : [...ls, line]))}
              inCart={(pid) => lines.filter((l) => l.productId === pid).reduce((s, l) => s + l.quantity, 0)}
            />
            {lines.length > 0 && (
              <p className={cn("rounded-xl px-3 py-2 text-sm font-semibold", difference > 0 ? "bg-amber-50 text-amber-900" : difference < 0 ? "bg-blue-50 text-blue-900" : "bg-slate-50 text-slate-700")}>
                New items {formatRs(newTotal)} − returned {formatRs(approvedValue)} ={" "}
                {difference > 0 ? `customer pays ${formatRs(difference)} on delivery` : difference < 0 ? `you refund ${formatRs(-difference)}` : "no difference"}
              </p>
            )}
          </div>
        )}

        {!r.isDispute && (
          <Checkbox
            label="Customer sends the item back first"
            description={requiresReturn ? "Mark “Item received” when it reaches you — then the refund is recorded." : "No return needed (e.g. missing item or low value)."}
            checked={requiresReturn}
            onChange={(e) => setRequiresReturn(e.target.checked)}
          />
        )}
        {requiresReturn && !r.isDispute && (
          <Field label="Message for the customer" hint="Optional — e.g. where to send the parcel. A standard message is used otherwise.">
            <Textarea rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={1000} />
          </Field>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Reject / ask info / escalate / receive
// ---------------------------------------------------------------------------

const TEXT_ACTIONS = {
  reject: { title: "Reject this request?", text: "The customer sees your reason on their tracking page and gets an SMS.", label: "Reason", field: "reason", verb: "Reject request", danger: true },
  info: { title: "Ask the customer", text: "They reply (with photos) on their tracking page. You get a notification.", label: "Your question", field: "question", verb: "Send question", danger: false },
  escalate: { title: "Ask Karobar support to help?", text: "Our team reviews the case with you, the customer and the courier.", label: "What's the problem?", field: "reason", verb: "Send to support", danger: false },
} as const;

function TextActionModal({ r, kind, onClose }: { r: ReturnDetailDTO; kind: keyof typeof TEXT_ACTIONS; onClose: () => void }) {
  const toast = useToast();
  const reject = useReject(r.id);
  const info = useAskInfo(r.id);
  const escalate = useEscalate(r.id);
  const m = kind === "reject" ? reject : kind === "info" ? info : escalate;
  const cfg = TEXT_ACTIONS[kind];
  const [text, setText] = useState("");
  const run = () => {
    const done = { onSuccess: () => (toast.success(kind === "reject" ? "Request rejected" : kind === "info" ? "Question sent" : "Sent to Karobar support"), onClose()), onError: (e: unknown) => toast.error(msg(e, "Couldn't save")) };
    if (kind === "reject") reject.mutate({ reason: text }, done);
    else if (kind === "info") info.mutate({ question: text }, done);
    else escalate.mutate({ reason: text }, done);
  };
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={cfg.title}
      description={cfg.text}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={m.isPending}>
            Cancel
          </Button>
          <Button variant={cfg.danger ? "danger" : "primary"} onClick={run} loading={m.isPending}>
            {cfg.verb}
          </Button>
        </>
      }
    >
      <Field label={cfg.label} required error={fieldErr(m.error, cfg.field)}>
        <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} data-autofocus />
      </Field>
    </Modal>
  );
}

function ReceiveModal({ r, onClose }: { r: ReturnDetailDTO; onClose: () => void }) {
  const toast = useToast();
  const receive = useReceive(r.id);
  const [action, setAction] = useState<"restock" | "write_off">(r.reason === "damaged" ? "write_off" : "restock");
  const [note, setNote] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Did the item come back?"
      description={r.resolution === "refund" ? `A refund of ${formatRs(r.approvedAmount ?? 0)} is recorded for you to pay.` : "The request is completed."}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={receive.isPending}>
            Cancel
          </Button>
          <Button onClick={() => receive.mutate({ action, note: note || undefined }, { onSuccess: () => (toast.success("Item received"), onClose()), onError: (e) => toast.error(msg(e, "Couldn't save")) })} loading={receive.isPending}>
            Item received
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-2" role="radiogroup" aria-label="What to do with the item">
          {(
            [
              ["restock", "Put back in stock", "It's fine to sell again"],
              ["write_off", "Write it off", "Damaged — don't add to stock"],
            ] as const
          ).map(([value, title, text]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={action === value}
              onClick={() => setAction(value)}
              className={cn("min-h-11 rounded-xl border px-3 py-2.5 text-left", action === value ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500" : "border-slate-200")}
            >
              <span className="block text-sm font-bold text-slate-900">{title}</span>
              <span className="block text-xs text-slate-500">{text}</span>
            </button>
          ))}
        </div>
        <Field label="Note" hint="Optional">
          <TextInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
        </Field>
      </div>
    </Modal>
  );
}
