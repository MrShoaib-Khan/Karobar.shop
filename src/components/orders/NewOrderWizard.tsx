"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, ArrowRight, Ban, Check, MapPin, ShoppingBag, UserCheck, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { Badge, Button, Card, CardBody, CardFooter, CardHeader, Field, PageHeader, Spinner, TextInput, Textarea, useToast } from "@/components/ui";
import { DEFAULT_COD_LIMIT } from "@/constants/orders";
import { offeredMethods, PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/constants/payments";
import { useMe } from "@/hooks/useMe";
import { cn } from "@/lib/cn";
import { isApiError, type FieldErrors } from "@/lib/fetcher";
import { normalizePhone } from "@/lib/phone";
import { addressLine, displayPhone, formatRs } from "@/services/orders/format";
import { CUSTOMER_SEGMENT_LABELS } from "@/types/customer";
import type { AddressDTO } from "@/types/order";
import { addressInputSchema } from "@/validators/customers";
import { orderCustomerInputSchema } from "@/validators/orders";

import { lookupCustomer } from "../customers/hooks";
import { RiskWarning } from "../returns/bits";

import { CityOptions, Row } from "./bits";
import CartLines from "./CartLines";
import { useCreateOrder } from "./hooks";
import { PAYMENT_HINTS } from "./labels";
import ProductPicker, { type CartLine } from "./ProductPicker";

const STEPS = [
  { title: "Customer", description: "Type the customer's phone number. We'll find them if they've ordered before." },
  { title: "Products", description: "Search and add what they're buying." },
  { title: "Delivery", description: "Where should the parcel go?" },
  { title: "Payment", description: "How will the customer pay?" },
  { title: "Review", description: "Check everything, then create the order." },
] as const;

const PAY_OPTIONS: PaymentMethod[] = offeredMethods<PaymentMethod>(["cod", "bank_transfer", "jazzcash", "easypaisa"]);

type AddressForm = { line1: string; area: string; city: string; landmark: string };
const EMPTY_ADDRESS: AddressForm = { line1: "", area: "", city: "", landmark: "" };
const toForm = (a: AddressDTO): AddressForm => ({ line1: a.line1 ?? "", area: a.area ?? "", city: a.city ?? "", landmark: a.landmark ?? "" });

const toInt = (v: string) => (v.trim() === "" ? 0 : Number(v));

export default function NewOrderWizard() {
  const router = useRouter();
  const sp = useSearchParams();
  const toast = useToast();
  const qc = useQueryClient();
  const me = useMe();
  const create = useCreateOrder();
  const codLimit = me.data?.user.settings?.codLimit ?? DEFAULT_COD_LIMIT;

  const [step, setStep] = useState(0);
  const [phone, setPhone] = useState(() => sp.get("phone") ?? "");
  const [name, setName] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [lines, setLines] = useState<CartLine[]>([]);
  const [address, setAddress] = useState<AddressForm | null>(null);
  const [customerNote, setCustomerNote] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cod");
  const [shippingFee, setShippingFee] = useState("");
  const [discount, setDiscount] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [lineErrors, setLineErrors] = useState<Record<number, string>>({});

  // Customer lookup by phone (debounced by validity: only valid numbers are looked up).
  const e164 = normalizePhone(phone);
  const lookup = useQuery({ queryKey: ["customers", "lookup", e164], queryFn: () => lookupCustomer(e164!), enabled: Boolean(e164), staleTime: 60_000 });
  const found = e164 ? lookup.data : undefined;
  const customerName = name ?? found?.name ?? "";
  const savedAddresses = found?.addresses ?? [];
  const addr = address ?? (savedAddresses[0] ? toForm(savedAddresses[0]) : EMPTY_ADDRESS);

  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const itemCount = lines.reduce((s, l) => s + l.quantity, 0);
  const fee = toInt(shippingFee);
  const disc = toInt(discount);
  const total = subtotal + (Number.isFinite(fee) ? fee : 0) - (Number.isFinite(disc) ? disc : 0);
  const overCod = paymentMethod === "cod" && total > codLimit;

  const inCart = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lines) m.set(l.productId, (m.get(l.productId) ?? 0) + l.quantity);
    return (id: string) => m.get(id) ?? 0;
  }, [lines]);

  const err = (key: string) => errors[key]?.[0];

  // --- step validation (same zod schemas as the API) ---
  function validate(s: number): FieldErrors | null {
    if (s === 0) {
      if (found?.isBlocked) return { "customer.phone": ["This customer is blocked"] };
      const r = orderCustomerInputSchema.safeParse({ name: customerName, phone, email });
      if (!r.success) return prefix("customer", r.error.issues);
    }
    if (s === 1 && lines.length === 0) return { items: ["Add at least one product"] };
    if (s === 2) {
      const r = addressInputSchema.safeParse(addr);
      if (!r.success) return prefix("shippingAddress", r.error.issues);
    }
    if (s === 3) {
      const out: FieldErrors = {};
      if (!Number.isInteger(fee) || fee < 0) out.shippingFee = ["Enter whole rupees, e.g. 250"];
      if (!Number.isInteger(disc) || disc < 0) out.discount = ["Enter whole rupees, e.g. 100"];
      else if (disc > subtotal + fee) out.discount = ["Discount can't be more than the order amount"];
      if (overCod) out.paymentMethod = [`Cash on delivery is limited to ${formatRs(codLimit)} per order`];
      if (Object.keys(out).length) return out;
    }
    return null;
  }

  function goTo(target: number) {
    for (let s = 0; s < target; s++) {
      const problems = validate(s);
      if (problems) {
        setErrors(problems);
        setStep(s);
        return;
      }
    }
    setErrors({});
    setStep(target);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function submit() {
    for (let s = 0; s < 4; s++) {
      const problems = validate(s);
      if (problems) {
        setErrors(problems);
        setStep(s);
        return;
      }
    }
    setLineErrors({});
    create.mutate(
      {
        customer: { name: customerName, phone, email: email || undefined },
        items: lines.map((l) => ({ productId: l.productId, quantity: l.quantity, variantSelection: l.variantSelection })),
        shippingAddress: { line1: addr.line1, area: addr.area, city: addr.city, landmark: addr.landmark },
        shippingFee: fee,
        discount: disc,
        paymentMethod,
        customerNote: customerNote || undefined,
        note: note || undefined,
      },
      {
        onSuccess: (order) => {
          toast.success(`Order ${order.orderNumber} created`, `${formatRs(order.total)} · ${order.customer.name}`);
          router.push(`/dashboard/orders/${order.id}`);
        },
        onError: (e) => {
          if (!isApiError(e)) return toast.error("Couldn't create the order", "Please try again.");
          const fieldErrors = e.errors ?? {};
          const perLine: Record<number, string> = {};
          for (const [key, msgs] of Object.entries(fieldErrors)) {
            const m = key.match(/^items\.(\d+)\./);
            if (m && msgs?.[0]) perLine[Number(m[1])] = msgs[0];
          }
          setLineErrors(perLine);
          setErrors(fieldErrors);
          if (e.code === "OUT_OF_STOCK") void qc.invalidateQueries({ queryKey: ["products"] });
          const keys = Object.keys(fieldErrors);
          const target = keys.some((k) => k.startsWith("customer")) || e.code === "CUSTOMER_BLOCKED"
            ? 0
            : keys.some((k) => k.startsWith("items"))
              ? 1
              : keys.some((k) => k.startsWith("shippingAddress"))
                ? 2
                : keys.some((k) => ["paymentMethod", "shippingFee", "discount"].includes(k))
                  ? 3
                  : step;
          setStep(target);
          toast.error(e.message);
        },
      }
    );
  }

  const updateAddress = (patch: Partial<AddressForm>) => setAddress({ ...addr, ...patch });

  // --- step bodies ---
  const body: ReactNode[] = [
    // 0 — customer
    <div key="c" className="space-y-4">
      <Field label="Phone number" required error={err("customer.phone")} hint="Pakistani mobile, e.g. 0300 1234567">
        <TextInput
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            setName(null);
            setAddress(null);
          }}
          placeholder="0300 1234567"
          data-autofocus
        />
      </Field>

      {e164 && lookup.isFetching && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner size={16} /> Looking up customer…
        </p>
      )}
      {e164 && !lookup.isFetching && found && !found.isBlocked && (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-3">
          <UserCheck size={20} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden />
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-emerald-900">
              Returning customer · {CUSTOMER_SEGMENT_LABELS[found.segment]}
            </p>
            <p className="text-emerald-800">
              {found.stats.ordersCount} {found.stats.ordersCount === 1 ? "order" : "orders"}
              {found.stats.totalSpent ? ` · ${formatRs(found.stats.totalSpent)} spent` : ""}
            </p>
          </div>
        </div>
      )}
      {e164 && !lookup.isFetching && found && !found.isBlocked && found.riskScore >= 30 && <RiskWarning customerId={found.id} name={found.name} score={found.riskScore} />}
      {e164 && !lookup.isFetching && found?.isBlocked && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3">
          <Ban size={20} className="mt-0.5 shrink-0 text-red-600" aria-hidden />
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-red-800">{found.name} is blocked</p>
            <p className="text-red-700">
              {found.blockedReason ? `Reason: ${found.blockedReason}. ` : ""}
              <Link href={`/dashboard/customers/${found.id}`} className="font-semibold underline">
                Open customer
              </Link>{" "}
              to unblock.
            </p>
          </div>
        </div>
      )}
      {e164 && !lookup.isFetching && lookup.isSuccess && !found && (
        <p className="flex items-center gap-2 text-sm text-slate-600">
          <UserPlus size={18} className="text-emerald-600" aria-hidden /> New customer — we&apos;ll save them with this order.
        </p>
      )}

      <Field label="Customer name" required error={err("customer.name")}>
        <TextInput value={customerName} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sana Malik" autoComplete="off" />
      </Field>
      <Field label="Email" hint="Optional" error={err("customer.email")}>
        <TextInput type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
      </Field>
    </div>,

    // 1 — products
    <div key="p" className="space-y-4">
      {lines.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-slate-800">In this order</p>
          <CartLines
            lines={lines}
            errors={lineErrors}
            onQty={(key, q) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, quantity: q } : l)))}
            onRemove={(key) => {
              setLines((ls) => ls.filter((l) => l.key !== key));
              setLineErrors({});
            }}
          />
        </div>
      )}
      {err("items") && (
        <p role="alert" className="text-sm font-medium text-red-600">
          {err("items")}
        </p>
      )}
      <div className="space-y-2">
        <p className="text-sm font-semibold text-slate-800">{lines.length ? "Add more" : "Add products"}</p>
        <ProductPicker
          inCart={inCart}
          onAdd={(line) => {
            setErrors({});
            setLines((ls) => {
              const same = ls.find((l) => l.key === line.key);
              return same ? ls.map((l) => (l.key === line.key ? { ...l, quantity: l.quantity + line.quantity, stock: line.stock } : l)) : [...ls, line];
            });
          }}
        />
      </div>
    </div>,

    // 2 — delivery
    <div key="d" className="space-y-4">
      {savedAddresses.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-slate-800">Saved addresses</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {savedAddresses.map((a, i) => {
              const selected = addr.line1 === a.line1 && addr.city === a.city;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setAddress(toForm(a))}
                  aria-pressed={selected}
                  className={cn(
                    "flex min-h-11 items-start gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition",
                    selected ? "border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20" : "border-slate-200 hover:border-emerald-300"
                  )}
                >
                  <MapPin size={16} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden />
                  <span className="min-w-0 text-slate-700">{addressLine(a)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <Field label="Address" required error={err("shippingAddress.line1")} hint="House / flat, street, block">
        <TextInput value={addr.line1} onChange={(e) => updateAddress({ line1: e.target.value })} placeholder="House 12, Street 4, Block B" autoComplete="street-address" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Area" error={err("shippingAddress.area")}>
          <TextInput value={addr.area} onChange={(e) => updateAddress({ area: e.target.value })} placeholder="e.g. Gulberg III" />
        </Field>
        <Field label="City" required error={err("shippingAddress.city")}>
          <TextInput value={addr.city} onChange={(e) => updateAddress({ city: e.target.value })} placeholder="e.g. Lahore" list="pk-cities" autoComplete="address-level2" />
        </Field>
      </div>
      <CityOptions id="pk-cities" />
      <Field label="Landmark" hint="Helps the rider find the place" error={err("shippingAddress.landmark")}>
        <TextInput value={addr.landmark} onChange={(e) => updateAddress({ landmark: e.target.value })} placeholder="e.g. Near Jamia Masjid" />
      </Field>
      <Field label="Note from the customer" hint="Optional — printed for the rider" error={err("customerNote")}>
        <Textarea rows={2} value={customerNote} onChange={(e) => setCustomerNote(e.target.value)} placeholder="e.g. Call before coming" maxLength={1000} />
      </Field>
    </div>,

    // 3 — payment
    <div key="pay" className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-slate-800">Payment method</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {PAY_OPTIONS.map((m) => {
            const selected = paymentMethod === m;
            return (
              <label
                key={m}
                className={cn(
                  "flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition",
                  selected ? "border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20" : "border-slate-200 hover:border-emerald-300"
                )}
              >
                <input type="radio" name="payment" value={m} checked={selected} onChange={() => setPaymentMethod(m)} className="mt-1 h-4 w-4 accent-emerald-600" />
                <span>
                  <span className="block text-sm font-semibold text-slate-900">
                    {PAYMENT_METHOD_LABELS[m]}
                    {m === "cod" && <Badge tone="green" className="ml-2">Most used</Badge>}
                  </span>
                  <span className="block text-xs text-slate-500">{PAYMENT_HINTS[m]}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {(overCod || err("paymentMethod")) && (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden />
          <p>
            {err("paymentMethod") ?? `Cash on delivery is limited to ${formatRs(codLimit)} per order.`} Ask for advance payment (bank transfer or JazzCash) or split
            the order.
          </p>
        </div>
      )}
      <div className="grid grid-cols-2 gap-4">
        <Field label="Delivery charge" error={err("shippingFee")}>
          <TextInput inputMode="numeric" prefix="Rs" value={shippingFee} onChange={(e) => setShippingFee(e.target.value.replace(/[^\d]/g, ""))} placeholder="0" />
        </Field>
        <Field label="Discount" error={err("discount")}>
          <TextInput inputMode="numeric" prefix="Rs" value={discount} onChange={(e) => setDiscount(e.target.value.replace(/[^\d]/g, ""))} placeholder="0" />
        </Field>
      </div>
    </div>,

    // 4 — review
    <div key="r" className="space-y-5">
      <ReviewBlock title="Customer" onEdit={() => setStep(0)}>
        <p className="font-semibold text-slate-900">{customerName}</p>
        <p className="text-slate-600">{displayPhone(e164)}</p>
      </ReviewBlock>
      <ReviewBlock title={`Items (${itemCount})`} onEdit={() => setStep(1)}>
        <ul className="space-y-1">
          {lines.map((l) => (
            <li key={l.key} className="flex justify-between gap-3">
              <span className="min-w-0 truncate text-slate-700">
                {l.quantity}× {l.name}
                {l.variantSelection.length ? ` (${l.variantSelection.map((v) => v.option).join(", ")})` : ""}
              </span>
              <span className="shrink-0 font-medium text-slate-900">{formatRs(l.unitPrice * l.quantity)}</span>
            </li>
          ))}
        </ul>
      </ReviewBlock>
      <ReviewBlock title="Delivery" onEdit={() => setStep(2)}>
        <p className="text-slate-700">{addressLine(addr)}</p>
        {addr.landmark && <p className="text-slate-500">Landmark: {addr.landmark}</p>}
        {customerNote && <p className="text-slate-500">Note: {customerNote}</p>}
      </ReviewBlock>
      <ReviewBlock title="Payment" onEdit={() => setStep(3)}>
        <p className="text-slate-700">{PAYMENT_METHOD_LABELS[paymentMethod]}</p>
      </ReviewBlock>
      <Field label="Internal note" hint="Optional — only you see this">
        <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Gift wrap, customer is a reseller" maxLength={2000} />
      </Field>
      <div className="lg:hidden">
        <Totals subtotal={subtotal} fee={fee} discount={disc} total={total} paymentMethod={paymentMethod} />
      </div>
    </div>,
  ];

  const last = step === STEPS.length - 1;
  const primary = last ? (
    <Button size="lg" onClick={submit} loading={create.isPending} icon={<Check size={18} aria-hidden />} fullWidth className="sm:w-auto">
      Create order
    </Button>
  ) : (
    <Button size="lg" onClick={() => goTo(step + 1)} fullWidth className="sm:w-auto">
      Continue
      <ArrowRight size={18} aria-hidden />
    </Button>
  );
  const back =
    step > 0 ? (
      <Button size="lg" variant="secondary" onClick={() => setStep(step - 1)} aria-label="Back" className="px-4">
        <ArrowLeft size={18} aria-hidden />
        <span className="hidden sm:inline">Back</span>
      </Button>
    ) : null;

  return (
    <>
      <PageHeader
        backLink={
          <Link href="/dashboard/orders" className="-my-3 inline-flex min-h-11 items-center gap-1 pr-3 font-semibold text-emerald-700 hover:text-emerald-800">
            <ArrowLeft size={16} aria-hidden /> Orders
          </Link>
        }
        title="New order"
        description="Add an order you took on the phone, WhatsApp or in your shop."
      />

      <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <StepNav step={step} onStep={(s) => (s < step ? setStep(s) : goTo(s))} />
          <Card>
            <CardHeader title={`${step + 1}. ${STEPS[step].title}`} description={STEPS[step].description} />
            <CardBody>{body[step]}</CardBody>
            <CardFooter className="hidden justify-between lg:flex">
              <div>{back}</div>
              {primary}
            </CardFooter>
          </Card>
        </div>

        <aside className="hidden lg:sticky lg:top-4 lg:block">
          <Card>
            <CardHeader title="Order summary" />
            <CardBody className="space-y-3">
              {customerName || e164 ? (
                <div className="text-sm">
                  <p className="font-semibold text-slate-900">{customerName || "New customer"}</p>
                  <p className="text-slate-500">{displayPhone(e164)}</p>
                </div>
              ) : (
                <p className="text-sm text-slate-500">No customer yet</p>
              )}
              {lines.length ? (
                <p className="flex items-center gap-2 text-sm text-slate-600">
                  <ShoppingBag size={16} aria-hidden /> {itemCount} {itemCount === 1 ? "item" : "items"}
                </p>
              ) : null}
              <Totals subtotal={subtotal} fee={fee} discount={disc} total={total} paymentMethod={paymentMethod} />
            </CardBody>
          </Card>
        </aside>
      </div>

      {/* phones: sticky action bar */}
      <div className="h-28 lg:hidden" aria-hidden />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur lg:hidden">
        <div className="mb-2 flex items-center justify-between text-sm">
          <span className="text-slate-500">
            {itemCount} {itemCount === 1 ? "item" : "items"} · {PAYMENT_METHOD_LABELS[paymentMethod]}
          </span>
          <span className="font-extrabold text-slate-900">{formatRs(total)}</span>
        </div>
        <div className="flex gap-2">
          {back}
          <div className="flex-1">{primary}</div>
        </div>
      </div>
    </>
  );
}

function prefix(base: string, issues: { path: PropertyKey[]; message: string }[]): FieldErrors {
  const out: Record<string, string[]> = {};
  for (const i of issues) {
    const key = [base, ...i.path.map(String)].join(".");
    (out[key] ??= []).push(i.message);
  }
  return out;
}

function StepNav({ step, onStep }: { step: number; onStep: (s: number) => void }) {
  const currentRef = useRef<HTMLButtonElement>(null);
  // Keep the current step visible when the pills scroll sideways on phones.
  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [step]);
  return (
    <nav aria-label="Steps" className="-mx-3 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:px-0">
      <ol className="flex min-w-max gap-1.5">
        {STEPS.map((s, i) => {
          const done = i < step;
          const current = i === step;
          return (
            <li key={s.title}>
              <button
                ref={current ? currentRef : undefined}
                type="button"
                onClick={() => onStep(i)}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "flex h-11 items-center gap-2 rounded-full border px-3 text-sm font-semibold transition",
                  current ? "border-emerald-600 bg-emerald-600 text-white" : done ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-500"
                )}
              >
                <span
                  className={cn(
                    "flex h-6 w-6 items-center justify-center rounded-full text-xs",
                    current ? "bg-white/20" : done ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-500"
                  )}
                >
                  {done ? <Check size={14} aria-hidden /> : i + 1}
                </span>
                {s.title}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function ReviewBlock({ title, onEdit, children }: { title: string; onEdit: () => void; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 px-3.5 py-3 text-sm">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400">{title}</h3>
        <button type="button" onClick={onEdit} className="-my-2 -mr-2 h-11 rounded-lg px-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">
          Change
        </button>
      </div>
      {children}
    </section>
  );
}

function Totals({ subtotal, fee, discount, total, paymentMethod }: { subtotal: number; fee: number; discount: number; total: number; paymentMethod: PaymentMethod }) {
  return (
    <dl className="rounded-xl bg-slate-50 px-3.5 py-2">
      <Row label="Subtotal">{formatRs(subtotal)}</Row>
      <Row label="Delivery">{fee ? formatRs(fee) : "Free"}</Row>
      {discount > 0 && <Row label="Discount">−{formatRs(discount)}</Row>}
      <Row label={paymentMethod === "cod" ? "Collect on delivery" : "Total"} strong>
        {formatRs(total)}
      </Row>
    </dl>
  );
}
