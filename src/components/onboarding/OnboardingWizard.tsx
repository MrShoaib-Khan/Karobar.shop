"use client";

import { ArrowLeft, Check, MessageCircle, PartyPopper } from "lucide-react";
import { FaInstagram, FaWhatsapp } from "react-icons/fa";
import { useId, useState, type FormEvent, type ReactNode } from "react";

import LogoUploader from "@/components/settings/LogoUploader";
import { useSettings, useSettingsMutation, type SellerSettings } from "@/components/settings/useSettings";
import { Button, ButtonLink, Card, ErrorState, Field, Select, Skeleton, Textarea, TextInput } from "@/components/ui";
import { PROVINCES } from "@/constants/geo";
import type { BusinessCategory, OnboardingStep } from "@/constants/users";
import { cn } from "@/lib/cn";
import { apiPatch, apiPost, isApiError } from "@/lib/fetcher";

import { CategoryPicker, CityOptions } from "./shared";

type WizardStep = Exclude<OnboardingStep, "done">;
const STEPS: { key: WizardStep; label: string }[] = [
  { key: "business", label: "Your business" },
  { key: "location", label: "Location & logo" },
  { key: "product", label: "First product" },
  { key: "channel", label: "Connect a channel" },
];

type StepBody =
  | { step: "business"; businessName: string; category: string }
  | { step: "location"; city: string; province?: string; address?: string }
  | { step: "product" | "channel"; action: "done" | "skip" };

function useSaveStep() {
  return useSettingsMutation((body: StepBody) => apiPatch<SellerSettings>("/api/onboarding", body));
}

const err = (error: unknown, field: string) => (isApiError(error) ? error.fieldError(field) : undefined);

/** 4-step setup wizard. Resumes from `onboarding.step`; steps 3–4 can be skipped. */
export default function OnboardingWizard() {
  const { data, isLoading, error, refetch } = useSettings();
  // null = follow the saved progress; set when the seller goes back to an earlier step.
  const [viewing, setViewing] = useState<WizardStep | null>(null);

  if (isLoading) {
    return (
      <Frame>
        <Skeleton className="h-2 w-full rounded-full" />
        <Card className="mt-5 space-y-4 p-5">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-40 w-full" />
        </Card>
      </Frame>
    );
  }
  if (error || !data) {
    return (
      <Frame>
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      </Frame>
    );
  }

  if (data.onboarding.completed && !viewing) return <AllSet name={data.profile.businessName} />;

  const saved = data.onboarding.step === "done" ? "channel" : (data.onboarding.step as WizardStep);
  const current = viewing ?? saved;
  const index = STEPS.findIndex((s) => s.key === current);
  const back = index > 0 ? () => setViewing(STEPS[index - 1].key) : undefined;
  const advance = () => setViewing(null);

  return (
    <Frame>
      <Progress index={index} />
      <Card className="mt-5">
        {current === "business" && <BusinessStep data={data} onDone={advance} />}
        {current === "location" && <LocationStep data={data} onDone={advance} onBack={back} />}
        {current === "product" && <ProductStep onDone={advance} onBack={back} />}
        {current === "channel" && <ChannelStep onBack={back} />}
      </Card>
    </Frame>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-2xl pt-2 lg:pt-0">
      <div className="mb-4">
        <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">Set up your shop</h1>
        <p className="mt-1 text-sm text-slate-500">4 quick steps — aap yeh sab baad mein Settings se badal sakte hain.</p>
      </div>
      {children}
    </div>
  );
}

function Progress({ index }: { index: number }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <p className="font-semibold text-emerald-700">
          Step {index + 1} of {STEPS.length}
        </p>
        <p className="truncate font-medium text-slate-600 sm:hidden">{STEPS[index].label}</p>
      </div>
      <ol className="mt-2 grid grid-cols-4 gap-1.5" aria-label="Setup progress">
        {STEPS.map((s, i) => (
          <li key={s.key} aria-current={i === index ? "step" : undefined}>
            <span className={cn("block h-2 rounded-full transition-colors", i < index ? "bg-emerald-500" : i === index ? "bg-emerald-400" : "bg-slate-200")} />
            <span className={cn("mt-1.5 hidden text-xs sm:block", i === index ? "font-semibold text-slate-800" : "text-slate-400")}>
              {i < index && <Check size={12} className="mr-1 inline text-emerald-600" aria-hidden />}
              {s.label}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function StepHeader({ title, description }: { title: string; description: string }) {
  return (
    <div className="border-b border-slate-100 px-4 py-4 sm:px-6">
      <h2 className="text-lg font-bold tracking-tight text-slate-900">{title}</h2>
      <p className="mt-0.5 text-sm text-slate-500">{description}</p>
    </div>
  );
}

function StepFooter({ onBack, children }: { onBack?: () => void; children: ReactNode }) {
  return (
    <div className="flex flex-col-reverse gap-2 border-t border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
      {onBack ? (
        <Button variant="ghost" icon={<ArrowLeft size={16} aria-hidden />} onClick={onBack}>
          Back
        </Button>
      ) : (
        <span />
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row">{children}</div>
    </div>
  );
}

function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
      {error instanceof Error ? error.message : "Something went wrong. Please try again."}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Step 1 — business name + category
// ---------------------------------------------------------------------------

function BusinessStep({ data, onDone }: { data: SellerSettings; onDone: () => void }) {
  const [businessName, setBusinessName] = useState(data.profile.businessName);
  const [category, setCategory] = useState<BusinessCategory | "">(data.profile.category as BusinessCategory | "");
  const [missing, setMissing] = useState<string | null>(null);
  const save = useSaveStep();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!category) return setMissing("Choose the category that fits best");
    setMissing(null);
    save.mutate({ step: "business", businessName, category }, { onSuccess: onDone });
  };

  return (
    <form onSubmit={submit} noValidate>
      <StepHeader title="Tell us about your business" description="This is how customers will see your shop." />
      <div className="space-y-5 px-4 py-5 sm:px-6">
        <Field label="Business name" required error={err(save.error, "businessName")}>
          <TextInput value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="e.g. Ayesha's Boutique" autoComplete="organization" />
        </Field>
        <CategoryPicker value={category} onChange={(v) => setCategory(v)} error={missing ?? err(save.error, "category")} />
        {!err(save.error, "businessName") && !err(save.error, "category") && <FormError error={save.error} />}
      </div>
      <StepFooter>
        <Button type="submit" size="lg" loading={save.isPending}>
          Continue
        </Button>
      </StepFooter>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Step 2 — city / address / logo
// ---------------------------------------------------------------------------

function LocationStep({ data, onDone, onBack }: { data: SellerSettings; onDone: () => void; onBack?: () => void }) {
  const cityListId = useId();
  const [city, setCity] = useState(data.profile.city);
  const [province, setProvince] = useState(data.profile.province);
  const [address, setAddress] = useState(data.profile.address);
  const save = useSaveStep();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ step: "location", city, province, address }, { onSuccess: onDone });
  };

  return (
    <form onSubmit={submit} noValidate>
      <StepHeader title="Where is your business?" description="Couriers and customers need your city. The logo is optional." />
      <div className="space-y-4 px-4 py-5 sm:px-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="City" required error={err(save.error, "city")}>
            <TextInput value={city} onChange={(e) => setCity(e.target.value)} list={cityListId} placeholder="e.g. Lahore" autoComplete="address-level2" />
          </Field>
          <CityOptions id={cityListId} />
          <Field label="Province" error={err(save.error, "province")}>
            <Select value={province} onChange={(e) => setProvince(e.target.value)} placeholder="Choose province" options={PROVINCES.map((p) => ({ value: p, label: p }))} />
          </Field>
        </div>
        <Field label="Shop or pickup address" hint="Optional — used for courier pickups." error={err(save.error, "address")}>
          <Textarea rows={2} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="e.g. Shop 12, Liberty Market, Gulberg" autoComplete="street-address" />
        </Field>
        <div>
          <p className="mb-2 text-sm font-semibold text-slate-800">Logo</p>
          <LogoUploader logoUrl={data.profile.logoUrl} businessName={data.profile.businessName} />
        </div>
        {!err(save.error, "city") && <FormError error={save.error} />}
      </div>
      <StepFooter onBack={onBack}>
        <Button type="submit" size="lg" loading={save.isPending}>
          Continue
        </Button>
      </StepFooter>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Step 3 — first product (uses the Products API)
// ---------------------------------------------------------------------------

function ProductStep({ onDone, onBack }: { onDone: () => void; onBack?: () => void }) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("1");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Set once the product exists, so a retry (e.g. the step save failed) doesn't add it twice.
  const [createdId, setCreatedId] = useState<string | null>(null);
  const save = useSaveStep();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setProblem(null);
    const priceNum = Number(price.replace(/,/g, ""));
    const stockNum = Number(stock);
    const found: Record<string, string> = {};
    if (name.trim().length < 2) found.name = "Enter the product name";
    if (!Number.isInteger(priceNum) || priceNum <= 0) found.price = "Enter the price in whole rupees, e.g. 2500";
    if (!Number.isInteger(stockNum) || stockNum < 0) found.stockQuantity = "Enter how many you have, e.g. 10";
    setErrors(found);
    if (Object.keys(found).length) return;

    setSaving(true);
    try {
      if (!createdId) {
        const { product } = await apiPost<{ product: { id: string } }>("/api/products", {
          name: name.trim(),
          price: priceNum,
          stockQuantity: stockNum,
          ...(description.trim() ? { description: description.trim() } : {}),
          status: "active",
        });
        setCreatedId(product.id);
      }
      save.mutate({ step: "product", action: "done" }, { onSuccess: onDone, onSettled: () => setSaving(false) });
    } catch (error) {
      setSaving(false);
      if (isApiError(error) && (error.status === 404 || error.status === 405)) {
        setProblem("Adding products isn't switched on yet. Skip this step for now — you can add products later from the Products page.");
      } else if (isApiError(error) && error.errors) {
        setErrors({ name: error.fieldError("name"), price: error.fieldError("price"), stockQuantity: error.fieldError("stockQuantity"), description: error.fieldError("description") });
        setProblem(error.message);
      } else {
        setProblem(error instanceof Error ? error.message : "Couldn't save the product. Please try again.");
      }
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <StepHeader title="Add your first product" description="Just the basics — photos and variants can be added later from Products." />
      <div className="space-y-4 px-4 py-5 sm:px-6">
        <Field label="Product name" required error={errors.name}>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Embroidered lawn suit" />
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Field label="Price" required error={errors.price}>
            <TextInput value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d,]/g, ""))} inputMode="numeric" prefix="Rs" placeholder="2,500" />
          </Field>
          <Field label="In stock" required error={errors.stockQuantity}>
            <TextInput value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="10" />
          </Field>
        </div>
        <Field label="Description" hint="Optional" error={errors.description}>
          <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Size, colour, material, flavour…" />
        </Field>
        {(problem || save.error) && <FormError error={problem ? new Error(problem) : save.error} />}
      </div>
      <StepFooter onBack={onBack}>
        <Button variant="secondary" size="lg" disabled={saving} loading={save.isPending && !saving} onClick={() => save.mutate({ step: "product", action: "skip" }, { onSuccess: onDone })}>
          Skip for now
        </Button>
        <Button type="submit" size="lg" loading={saving}>
          Save product
        </Button>
      </StepFooter>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Step 4 — connect a channel
// ---------------------------------------------------------------------------

function ChannelStep({ onBack }: { onBack?: () => void }) {
  const save = useSaveStep();
  const [going, setGoing] = useState<"channels" | "skip" | null>(null);

  const finish = (action: "done" | "skip", to: string) => {
    setGoing(action === "done" ? "channels" : "skip");
    save.mutate({ step: "channel", action }, { onSuccess: () => window.location.assign(to), onError: () => setGoing(null) });
  };

  return (
    <div>
      <StepHeader title="Connect WhatsApp or Instagram" description="Customers message you there — your AI agent can reply and take orders for you." />
      <div className="grid gap-3 px-4 py-5 sm:grid-cols-2 sm:px-6">
        <ChannelCard icon={<FaWhatsapp size={22} />} tone="bg-emerald-50 text-emerald-600" title="WhatsApp Business" text="Reply to customers and take orders on WhatsApp." />
        <ChannelCard icon={<FaInstagram size={22} />} tone="bg-pink-50 text-pink-600" title="Instagram" text="Answer DMs about your posts automatically." />
      </div>
      <div className="px-4 pb-5 sm:px-6">
        <FormError error={save.error} />
      </div>
      <StepFooter onBack={onBack}>
        <Button variant="secondary" size="lg" loading={going === "skip"} disabled={going === "channels"} onClick={() => finish("skip", "/dashboard")}>
          Skip for now
        </Button>
        <Button size="lg" icon={<MessageCircle size={18} aria-hidden />} loading={going === "channels"} disabled={going === "skip"} onClick={() => finish("done", "/dashboard/channels")}>
          Connect a channel
        </Button>
      </StepFooter>
    </div>
  );
}

function ChannelCard({ icon, tone, title, text }: { icon: ReactNode; tone: string; title: string; text: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-slate-200 p-4">
      <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", tone)} aria-hidden>
        {icon}
      </span>
      <div className="min-w-0">
        <p className="font-semibold text-slate-900">{title}</p>
        <p className="mt-0.5 text-sm text-slate-500">{text}</p>
      </div>
    </div>
  );
}

function AllSet({ name }: { name: string }) {
  return (
    <Frame>
      <Card className="px-5 py-10 text-center sm:px-10">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
          <PartyPopper size={28} aria-hidden />
        </div>
        <h2 className="mt-4 text-xl font-extrabold text-slate-900">{name ? `${name} is ready` : "Your shop is ready"}</h2>
        <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">Mubarak ho! Add products, connect your channels and start taking orders.</p>
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <ButtonLink href="/dashboard" size="lg">
            Go to dashboard
          </ButtonLink>
          <ButtonLink href="/dashboard/settings" variant="secondary" size="lg">
            Business settings
          </ButtonLink>
        </div>
      </Card>
    </Frame>
  );
}
