"use client";

import { AlertTriangle, Copy, Truck } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { BookingSheet } from "@/components/shipping/BookingSheet";
import { formatDays, formatKg } from "@/components/shipping/format";
import { useOrderShipping } from "@/components/shipping/hooks";
import { ShipmentActions } from "@/components/shipping/ShipmentActions";
import { TrackingTimeline } from "@/components/shipping/TrackingTimeline";
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, SkeletonText, StatusBadge, useToast } from "@/components/ui";
import { formatDate, formatRs } from "@/services/orders/format";
import type { OrderDTO } from "@/types/order";

import { Row } from "../bits";

/**
 * Shipping section of the order detail screen (Phase 3A): quote + book, tracking, label,
 * failed-delivery actions. The booking sheet can be opened from outside (the order's main
 * "Book courier" button) with `bookOpen` / `onBookOpenChange`.
 */
export default function ShippingPanel({ order, bookOpen, onBookOpenChange }: { order: OrderDTO; bookOpen?: boolean; onBookOpenChange?: (open: boolean) => void }) {
  const search = useSearchParams();
  const toast = useToast();
  const query = useOrderShipping(order.id);
  const [ownSheet, setOwnSheet] = useState(search.get("book") === "1");
  const sheet = bookOpen ?? ownSheet;
  const setSheet = onBookOpenChange ?? setOwnSheet;
  const [showAll, setShowAll] = useState(false);

  if (query.isLoading) {
    return (
      <Card>
        <CardHeader title="Shipping" />
        <CardBody>
          <SkeletonText lines={3} />
        </CardBody>
      </Card>
    );
  }
  if (query.isError || !query.data) {
    return (
      <Card>
        <CardHeader title="Shipping" />
        <ErrorState onRetry={() => void query.refetch()} />
      </Card>
    );
  }

  const { current, booking } = query.data;

  if (!current) {
    if (!["pending", "confirmed", "processing"].includes(order.status)) return null;
    const best = booking.quotes.quotes.find((q) => q.courier === booking.recommended);
    return (
      <Card>
        <CardHeader title="Shipping" />
        <CardBody className="space-y-3 text-sm">
          {best && booking.canBook ? (
            <div className="flex items-center gap-3 rounded-xl bg-emerald-50 px-3 py-2.5">
              <Truck size={18} className="shrink-0 text-emerald-700" aria-hidden />
              <p className="min-w-0 flex-1 text-emerald-900">
                <span className="font-semibold">{best.courierName}</span> · {formatRs(best.total)}
                <span className="block text-xs text-emerald-800">
                  Cheapest{booking.defaults.codAmount > 0 ? " with cash on delivery" : ""} · {formatDays(best.estimatedDays)} · {formatKg(booking.defaults.weightGrams)}
                </span>
              </p>
            </div>
          ) : (
            <p className="text-slate-600">{booking.reason}</p>
          )}
          {booking.canBook && (
            <Button fullWidth icon={<Truck size={16} aria-hidden />} onClick={() => setSheet(true)}>
              Book courier
            </Button>
          )}
        </CardBody>
        {booking.canBook && <BookingSheet open={sheet} onClose={() => setSheet(false)} orderId={order.id} orderNumber={order.orderNumber} context={booking} />}
      </Card>
    );
  }

  const s = current;
  return (
    <Card>
      <CardHeader title="Shipping" action={<StatusBadge status={s.status} />} />
      <CardBody className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-900">{s.courierName}</span>
          {s.testMode && <Badge tone="gray">Test courier</Badge>}
          {s.fragile && <Badge tone="amber">Fragile</Badge>}
        </div>
        {s.trackingNumber && (
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(s.trackingNumber!);
              toast.success("Tracking number copied");
            }}
            className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm text-slate-800 hover:bg-slate-100"
            aria-label={`Copy tracking number ${s.trackingNumber}`}
          >
            <span className="truncate">{s.trackingNumber}</span>
            <Copy size={16} className="shrink-0 text-slate-400" aria-hidden />
          </button>
        )}
        {s.problem && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-amber-900">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
            <p>{s.problem}</p>
          </div>
        )}
        {/* Re-attempt / Accept return live at the top of the order screen (FailedDeliveryCallout). */}
        <dl>
          <Row label="Shipping">{formatRs(s.shippingCharge + s.weightAdjustment)}</Row>
          {s.codAmount > 0 && <Row label={s.status === "delivered" ? "Rider collected" : ["returning", "returned"].includes(s.status) ? "Cash to collect (not paid)" : "Rider collects"}>{formatRs(s.codAmount)}</Row>}
          <Row label="Weight">
            {formatKg(s.chargeableWeightGrams)}
            {s.billedWeightGrams ? ` (courier: ${formatKg(s.billedWeightGrams)})` : ""}
          </Row>
          {s.returnCharge > 0 && <Row label="Return charge">{formatRs(s.returnCharge)}</Row>}
          {s.pickup.scheduledFor && s.status === "pickup_scheduled" && <Row label="Pickup">{formatDate(s.pickup.scheduledFor)}</Row>}
          {s.codRemittance.expectedAt && s.codRemittance.status === "pending" && <Row label="Cash expected by">{formatDate(s.codRemittance.expectedAt)}</Row>}
        </dl>
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Tracking</p>
          <TrackingTimeline events={s.events} limit={showAll ? undefined : 4} />
          {s.events.length > 4 && (
            <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-1 min-h-11 text-sm font-semibold text-emerald-700">
              {showAll ? "Show less" : `Show all ${s.events.length} updates`}
            </button>
          )}
        </div>
        <ShipmentActions shipment={s} />
      </CardBody>
    </Card>
  );
}
