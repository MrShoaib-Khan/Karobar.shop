"use client";

import { useMemo, useState } from "react";

import { Button, Field, Modal, Select, TextInput, Textarea, useToast } from "@/components/ui";
import type { Province } from "@/constants/geo";
import { isMethodOffered, PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type PaymentMethod } from "@/constants/payments";
import { isApiError, type FieldErrors } from "@/lib/fetcher";
import { displayPhone, formatRs } from "@/services/orders/format";
import type { OrderDTO } from "@/types/order";

import { CityOptions, Row } from "./bits";
import CartLines from "./CartLines";
import { useUpdateOrder } from "./hooks";
import ProductPicker, { cartKey, type CartLine } from "./ProductPicker";

const fromOrder = (order: OrderDTO): CartLine[] =>
  order.items.map((i) => ({
    key: cartKey(i.productId, i.variantSelection),
    productId: i.productId,
    name: i.name,
    sku: i.sku,
    imageUrl: i.imageUrl,
    variantSelection: i.variantSelection,
    unitPrice: i.unitPrice,
    quantity: i.quantity,
  }));

/** Edit everything that can change before pickup. The server re-prices new lines and checks stock. */
export default function EditOrderModal({ order, open, onClose }: { order: OrderDTO; open: boolean; onClose: () => void }) {
  const update = useUpdateOrder(order.id);
  const toast = useToast();
  const [name, setName] = useState(order.customer.name);
  const [phone, setPhone] = useState(displayPhone(order.customer.phone));
  const [line1, setLine1] = useState(order.shippingAddress.line1);
  const [area, setArea] = useState(order.shippingAddress.area ?? "");
  const [city, setCity] = useState(order.shippingAddress.city);
  const [landmark, setLandmark] = useState(order.shippingAddress.landmark ?? "");
  const [lines, setLines] = useState<CartLine[]>(() => fromOrder(order));
  const [shippingFee, setShippingFee] = useState(String(order.shippingFee || ""));
  const [discount, setDiscount] = useState(String(order.discount || ""));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(order.paymentMethod);
  const [customerNote, setCustomerNote] = useState(order.customerNote ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [adding, setAdding] = useState(false);

  const err = (k: string) => errors[k]?.[0];
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const total = subtotal + Number(shippingFee || 0) - Number(discount || 0);
  const lineErrors = useMemo(() => {
    const out: Record<number, string> = {};
    for (const [k, v] of Object.entries(errors)) {
      const m = k.match(/^items\.(\d+)\./);
      if (m && v?.[0]) out[Number(m[1])] = v[0];
    }
    return out;
  }, [errors]);
  const inCart = (id: string) => lines.filter((l) => l.productId === id).reduce((s, l) => s + l.quantity, 0);

  const save = () => {
    if (!lines.length) return setErrors({ items: ["An order needs at least one product"] });
    update.mutate(
      {
        customer: { name, phone },
        shippingAddress: { line1, area, city, landmark, province: order.shippingAddress.province as Province | undefined },
        items: lines.map((l) => ({ productId: l.productId, quantity: l.quantity, variantSelection: l.variantSelection })),
        shippingFee: Number(shippingFee || 0),
        discount: Number(discount || 0),
        paymentMethod,
        customerNote,
      },
      {
        onSuccess: () => {
          toast.success("Order updated");
          onClose();
        },
        onError: (e) => {
          setErrors(isApiError(e) ? (e.errors ?? {}) : {});
          toast.error(isApiError(e) ? e.message : "Couldn't save changes");
        },
      }
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!update.isPending}
      size="lg"
      title={`Edit ${order.orderNumber}`}
      description="You can change this order until the courier picks it up."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={update.isPending}>
            Cancel
          </Button>
          <Button onClick={save} loading={update.isPending}>
            Save changes
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        <section className="space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Customer</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" required error={err("customer.name")}>
              <TextInput value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Phone" required error={err("customer.phone")}>
              <TextInput type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Items</h3>
          {lines.length > 0 && (
            <CartLines
              lines={lines}
              errors={lineErrors}
              onQty={(key, q) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, quantity: q } : l)))}
              onRemove={(key) => setLines((ls) => ls.filter((l) => l.key !== key))}
            />
          )}
          {err("items") && <p className="text-sm font-medium text-red-600">{err("items")}</p>}
          {adding ? (
            <ProductPicker
              inCart={inCart}
              onAdd={(line) =>
                setLines((ls) => (ls.some((l) => l.key === line.key) ? ls.map((l) => (l.key === line.key ? { ...l, quantity: l.quantity + line.quantity } : l)) : [...ls, line]))
              }
            />
          ) : (
            <Button variant="secondary" onClick={() => setAdding(true)}>
              Add product
            </Button>
          )}
        </section>

        <section className="space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Delivery</h3>
          <Field label="Address" required error={err("shippingAddress.line1")}>
            <TextInput value={line1} onChange={(e) => setLine1(e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Area" error={err("shippingAddress.area")}>
              <TextInput value={area} onChange={(e) => setArea(e.target.value)} />
            </Field>
            <Field label="City" required error={err("shippingAddress.city")}>
              <TextInput value={city} onChange={(e) => setCity(e.target.value)} list="pk-cities-edit" />
            </Field>
          </div>
          <CityOptions id="pk-cities-edit" />
          <Field label="Landmark" error={err("shippingAddress.landmark")}>
            <TextInput value={landmark} onChange={(e) => setLandmark(e.target.value)} />
          </Field>
          <Field label="Note from the customer" error={err("customerNote")}>
            <Textarea rows={2} value={customerNote} onChange={(e) => setCustomerNote(e.target.value)} maxLength={1000} />
          </Field>
        </section>

        <section className="space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Payment</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Method" error={err("paymentMethod")} className="sm:col-span-1">
              <Select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)} options={PAYMENT_METHODS.filter((m) => isMethodOffered(m) || m === order.paymentMethod).map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))} />
            </Field>
            <Field label="Delivery charge" error={err("shippingFee")}>
              <TextInput inputMode="numeric" prefix="Rs" value={shippingFee} onChange={(e) => setShippingFee(e.target.value.replace(/[^\d]/g, ""))} placeholder="0" />
            </Field>
            <Field label="Discount" error={err("discount")}>
              <TextInput inputMode="numeric" prefix="Rs" value={discount} onChange={(e) => setDiscount(e.target.value.replace(/[^\d]/g, ""))} placeholder="0" />
            </Field>
          </div>
          <dl className="rounded-xl bg-slate-50 px-3.5 py-2">
            <Row label="Subtotal">{formatRs(subtotal)}</Row>
            <Row label="New total" strong>
              {formatRs(total)}
            </Row>
          </dl>
        </section>
      </div>
    </Modal>
  );
}
