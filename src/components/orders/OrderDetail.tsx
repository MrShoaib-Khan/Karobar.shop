"use client";

import { ArrowLeft, Clock, Lock, Mail, MapPin, MessageCircle, Pencil, Phone, SearchX, XCircle } from "lucide-react";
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
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  Skeleton,
  SkeletonText,
  StatusBadge,
  Textarea,
  useToast,
} from "@/components/ui";
import { ORDER_CHANNEL_LABELS } from "@/constants/channels";
import { isBeforePickup, type OrderStatus } from "@/constants/orders";
import { PAYMENT_METHOD_LABELS } from "@/constants/payments";
import { isApiError } from "@/lib/fetcher";
import { displayPhone, formatDateTime, formatRs } from "@/services/orders/format";
import type { OrderDTO } from "@/types/order";

import { Row, Thumb } from "./bits";
import EditOrderModal from "./EditOrderModal";
import { useCancelOrder, useOrder, useTransitionOrder } from "./hooks";
import { CONFIRM_COPY, PRIMARY_NEXT, actionLabel, actorLabel, doneText } from "./labels";
import OrderActivity from "./OrderActivity";
import OrderNotes from "./OrderNotes";
import OrderTimeline from "./OrderTimeline";
import PaymentPanel from "./panels/PaymentPanel";
import ReturnsPanel from "./panels/ReturnsPanel";
import ShippingPanel from "./panels/ShippingPanel";

const RTO_TEXT = "This order is in transit. Cancellation will result in RTO charges.";

function waLink(e164: string | null) {
  return e164 ? `https://wa.me/${e164.replace(/^\+/, "")}` : undefined;
}

export default function OrderDetail() {
  const { id } = useParams<{ id: string }>();
  const query = useOrder(id);

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-8 w-48" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-2">
            <SkeletonText lines={6} />
          </Card>
          <Card className="p-5">
            <SkeletonText lines={4} />
          </Card>
        </div>
      </div>
    );
  }
  if (query.error || !query.data) {
    const missing = isApiError(query.error) && query.error.status === 404;
    return (
      <Card>
        {missing ? (
          <EmptyState
            icon={SearchX}
            title="Order not found"
            description="It may have been removed, or it belongs to another shop."
            action={<ButtonLink href="/dashboard/orders" variant="secondary">Back to orders</ButtonLink>}
          />
        ) : (
          <ErrorState onRetry={() => void query.refetch()} />
        )}
      </Card>
    );
  }
  return <OrderView order={query.data} />;
}

function OrderView({ order }: { order: OrderDTO }) {
  const toast = useToast();
  const move = useTransitionOrder(order.id);
  const cancel = useCancelOrder(order.id);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState<OrderStatus | null>(null);
  const [cancelMode, setCancelMode] = useState<"before" | "rto" | null>(null);
  const [reason, setReason] = useState("");

  const editable = isBeforePickup(order);
  const primaryTo = PRIMARY_NEXT[order.status];
  const primary = primaryTo && order.allowedTransitions.includes(primaryTo) ? primaryTo : null;
  const secondary = order.allowedTransitions.filter((t) => t !== primary && t !== "cancelled");
  const canCancel = order.allowedTransitions.includes("cancelled") || order.status === "shipped";

  const doMove = (to: OrderStatus) => {
    move.mutate(
      { to },
      {
        onSuccess: (o) => {
          toast.success(doneText(o.orderNumber, to));
          setConfirming(null);
        },
        onError: (e) => {
          toast.error(isApiError(e) ? e.message : "Couldn't update the order");
          setConfirming(null);
        },
      }
    );
  };
  const onAction = (to: OrderStatus) => (CONFIRM_COPY[to] ? setConfirming(to) : doMove(to));

  const doCancel = () => {
    cancel.mutate(
      { reason: reason.trim() || undefined, acceptRto: cancelMode === "rto" },
      {
        onSuccess: (o) => {
          toast.success(o.status === "cancelled" ? `${o.orderNumber} cancelled` : `${o.orderNumber}: return started`);
          setCancelMode(null);
          setReason("");
        },
        onError: (e) => {
          if (isApiError(e) && e.code === "RTO_WARNING") return setCancelMode("rto");
          toast.error(isApiError(e) ? e.message : "Couldn't cancel the order");
          setCancelMode(null);
        },
      }
    );
  };

  const primaryButton = primary ? (
    <Button onClick={() => onAction(primary)} loading={move.isPending && !confirming} size="md">
      {actionLabel(order.status, primary)}
    </Button>
  ) : null;

  const finalStatus = order.status === "cancelled" || order.status === "returned";

  return (
    <>
      <PageHeader
        backLink={
          <Link href="/dashboard/orders" className="-my-3 inline-flex min-h-11 items-center gap-1 pr-3 font-semibold text-emerald-700 hover:text-emerald-800">
            <ArrowLeft size={16} aria-hidden /> Orders
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            {order.orderNumber}
            <StatusBadge status={order.status} />
          </span>
        }
        description={`Placed ${formatDateTime(order.createdAt)} · ${ORDER_CHANNEL_LABELS[order.channel]} order`}
        actions={
          <>
            {editable && (
              <Button variant="secondary" icon={<Pencil size={16} aria-hidden />} onClick={() => setEditing(true)}>
                Edit
              </Button>
            )}
            {secondary.map((t) => (
              <Button key={t} variant="secondary" onClick={() => onAction(t)} disabled={move.isPending}>
                {actionLabel(order.status, t)}
              </Button>
            ))}
            {canCancel && (
              <Button variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700" icon={<XCircle size={16} aria-hidden />} onClick={() => setCancelMode(editable ? "before" : "rto")}>
                Cancel order
              </Button>
            )}
            {primaryButton && <span className="hidden sm:contents">{primaryButton}</span>}
          </>
        }
      />

      {!editable && !finalStatus && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-card">
          <Lock size={18} className="mt-0.5 shrink-0 text-slate-500" aria-hidden />
          <p className="text-slate-700">
            <span className="font-semibold text-slate-900">Editing is locked.</span> Order is in transit — no changes possible.
          </p>
        </div>
      )}
      {order.status === "pending" && order.confirmBy && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm">
          <Clock size={18} className="mt-0.5 shrink-0 text-amber-700" aria-hidden />
          <p className="text-amber-900">
            Confirm this order by <span className="font-semibold">{formatDateTime(order.confirmBy)}</span>. Call or message the customer to check the address.
          </p>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
        <div className="min-w-0 lg:col-span-2">
            <Card>
              <CardHeader title={`Items (${order.items.reduce((n, i) => n + i.quantity, 0)})`} />
              <CardBody>
                <ul className="divide-y divide-slate-100">
                  {order.items.map((item) => (
                    <li key={item.id} className="flex items-center gap-3 py-3 first:pt-0">
                        <Thumb src={item.imageUrl} alt="" size={52} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-900">{item.name}</p>
                          <p className="truncate text-xs text-slate-500">
                            {[...item.variantSelection.map((v) => `${v.name}: ${v.option}`), item.sku ? `SKU ${item.sku}` : null].filter(Boolean).join(" · ")}
                          </p>
                          <p className="text-xs text-slate-500">
                            {item.quantity} × {formatRs(item.unitPrice)}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-bold text-slate-900">{formatRs(item.lineTotal)}</p>
                    </li>
                  ))}
                </ul>
                <dl className="mt-2 border-t border-slate-100 pt-2">
                  <Row label="Subtotal">{formatRs(order.subtotal)}</Row>
                  <Row label="Delivery">{order.shippingFee ? formatRs(order.shippingFee) : "Free"}</Row>
                  {order.discount > 0 && <Row label="Discount">−{formatRs(order.discount)}</Row>}
                  <Row label="Total" strong>
                    {formatRs(order.total)}
                  </Row>
                </dl>
              </CardBody>
            </Card>
        </div>

        <div className="min-w-0 space-y-4 lg:col-start-3 lg:row-span-2 lg:row-start-1">
          <Card>
            <CardHeader
              title="Customer"
              action={
                <Link href={`/dashboard/customers/${order.customer.id}`} className="-my-3 -mr-2 inline-flex min-h-11 items-center px-2 text-sm font-semibold text-emerald-700 hover:text-emerald-800">
                  View customer
                </Link>
              }
            />
            <CardBody className="space-y-3 text-sm">
              <p className="text-base font-semibold text-slate-900">{order.customer.name}</p>
              {order.customer.phone && (
                <div className="flex flex-wrap gap-2">
                  <a href={`tel:${order.customer.phone}`} className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 font-medium text-slate-700 hover:bg-slate-50">
                    <Phone size={16} aria-hidden /> {displayPhone(order.customer.phone)}
                  </a>
                  <a
                    href={waLink(order.customer.phone)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <MessageCircle size={16} aria-hidden /> WhatsApp
                  </a>
                </div>
              )}
              {order.customer.email && (
                <p className="flex items-center gap-2 break-all text-slate-600">
                  <Mail size={16} className="shrink-0" aria-hidden /> {order.customer.email}
                </p>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Delivery" />
            <CardBody className="space-y-2 text-sm">
              <p className="flex items-start gap-2 text-slate-700">
                <MapPin size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden />
                <span>
                  {[order.shippingAddress.line1, order.shippingAddress.line2, order.shippingAddress.area].filter(Boolean).join(", ")}
                  <br />
                  <span className="font-semibold text-slate-900">{order.shippingAddress.city}</span>
                  {order.shippingAddress.province ? `, ${order.shippingAddress.province}` : ""}
                </span>
              </p>
              {order.shippingAddress.landmark && <p className="text-slate-500">Landmark: {order.shippingAddress.landmark}</p>}
              {order.customerNote && <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-600">“{order.customerNote}”</p>}
              {(order.courier || order.trackingNumber) && (
                <dl className="border-t border-slate-100 pt-2">
                  {order.courier && <Row label="Courier">{order.courier}</Row>}
                  {order.trackingNumber && <Row label="Tracking">{order.trackingNumber}</Row>}
                </dl>
              )}
            </CardBody>
          </Card>

          <ShippingPanel order={order} />

          <Card>
            <CardHeader title="Payment" action={<StatusBadge status={order.paymentStatus} />} />
            <CardBody>
              <dl>
                <Row label="Method">{PAYMENT_METHOD_LABELS[order.paymentMethod]}</Row>
                {order.paymentMethod === "cod" && order.paymentStatus === "unpaid" && !finalStatus && <Row label="Rider collects">{formatRs(order.total)}</Row>}
                {order.amountPaid > 0 && <Row label="Paid">{formatRs(order.amountPaid)}</Row>}
                {order.amountRefunded > 0 && <Row label="Refunded">{formatRs(order.amountRefunded)}</Row>}
              </dl>
            </CardBody>
          </Card>

          <PaymentPanel order={order} />

          <Card>
            <CardBody>
              <dl>
                <Row label="Source">{ORDER_CHANNEL_LABELS[order.channel]}</Row>
                <Row label="Added by">{actorLabel(order.createdBy)}</Row>
                {order.cancelReason && <Row label="Cancel reason">{order.cancelReason}</Row>}
                <Row label="Last change">{formatDateTime(order.updatedAt)}</Row>
              </dl>
              {order.createdBy.type === "agent" && (
                <Badge tone="violet" className="mt-2">
                  Taken by your AI agent
                </Badge>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title="Timeline" />
            <CardBody>
              <OrderTimeline order={order} />
            </CardBody>
          </Card>

          <ReturnsPanel order={order} />

          <Card>
            <CardHeader title="Internal notes" description="Only you and your team see these." />
            <CardBody>
              <OrderNotes order={order} />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Activity" description="Every change to this order." />
            <CardBody>
              <OrderActivity orderId={order.id} />
            </CardBody>
          </Card>
        </div>
      </div>

      {/* phones: the main next step sticks to the bottom */}
      {primaryButton && (
        <>
          <div className="h-20 sm:hidden" aria-hidden />
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:hidden">
            <Button onClick={() => onAction(primary!)} loading={move.isPending && !confirming} size="lg" fullWidth>
              {actionLabel(order.status, primary!)}
            </Button>
          </div>
        </>
      )}

      {editing && <EditOrderModal order={order} open onClose={() => setEditing(false)} />}

      {confirming && CONFIRM_COPY[confirming] && (
        <ConfirmDialog
          open
          title={CONFIRM_COPY[confirming]!.title}
          description={CONFIRM_COPY[confirming]!.body}
          confirmLabel={CONFIRM_COPY[confirming]!.verb}
          loading={move.isPending}
          onConfirm={() => doMove(confirming)}
          onCancel={() => setConfirming(null)}
        />
      )}

      <ConfirmDialog
        open={cancelMode !== null}
        tone="danger"
        title={cancelMode === "rto" ? "Cancel an order in transit?" : "Cancel this order?"}
        description={
          cancelMode === "rto"
            ? `${RTO_TEXT} The courier brings the parcel back and charges for it.`
            : "The items go back into stock. This can't be undone."
        }
        confirmLabel={cancelMode === "rto" ? "Cancel & return parcel" : "Cancel order"}
        cancelLabel="Keep order"
        loading={cancel.isPending}
        onConfirm={doCancel}
        onCancel={() => setCancelMode(null)}
      >
        <Field label="Reason" hint="Optional — e.g. customer changed their mind">
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
        </Field>
      </ConfirmDialog>
    </>
  );
}
