"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button, Card, CardBody, CardFooter, CardHeader, Checkbox, ErrorState, Field, PageHeader, PhoneInput, Select, SkeletonText, TextInput, useToast } from "@/components/ui";
import { COURIERS, courierName } from "@/constants/couriers";
import { isApiError } from "@/lib/fetcher";
import type { DefaultCourierRule } from "@/models/ShippingSettings";

import { CityInput } from "./CityInput";
import { useSaveShippingSettings, useShippingSettings } from "./hooks";
import type { ShippingSettingsDTO } from "./types";

const RULES: { value: DefaultCourierRule; label: string }[] = [
  { value: "cheapest_cod", label: "Cheapest with cash on delivery" },
  { value: "cheapest", label: "Cheapest courier" },
  { value: "preferred", label: "Always my favourite courier" },
];

function Form({ initial }: { initial: ShippingSettingsDTO }) {
  const toast = useToast();
  const save = useSaveShippingSettings();
  const own = initial.useBusinessAddress ? null : initial.pickupAddress;
  const [useBusiness, setUseBusiness] = useState(initial.useBusinessAddress || !initial.pickupAddress);
  const [addr, setAddr] = useState({ name: own?.name ?? "", phone: own?.phone ?? "", line1: own?.line1 ?? "", area: own?.area ?? "", city: own?.city ?? "" });
  const [rule, setRule] = useState<DefaultCourierRule>(initial.defaultCourierRule);
  const [preferred, setPreferred] = useState(initial.preferredCourier ?? "");
  const [fragile, setFragile] = useState(initial.fragileDefault);
  const [kg, setKg] = useState(String(initial.defaultWeightGrams / 1000));
  const err = (k: string) => (isApiError(save.error) ? save.error.fieldError(k) : undefined);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(
          {
            useBusinessAddress: useBusiness,
            pickupAddress: useBusiness ? null : { name: addr.name || undefined, phone: addr.phone || undefined, line1: addr.line1, area: addr.area || undefined, city: addr.city },
            defaultCourierRule: rule,
            preferredCourier: rule === "preferred" ? ((preferred || null) as never) : null,
            fragileDefault: fragile,
            defaultWeightGrams: Math.round(Number(kg) * 1000),
          },
          { onSuccess: () => toast.success("Shipping settings saved"), onError: (e) => toast.error(isApiError(e) ? e.message : "Couldn't save") }
        );
      }}
      className="space-y-4"
    >
      <Card>
        <CardHeader title="Pickup address" description="Where couriers collect your parcels." />
        <CardBody className="space-y-4">
          <Checkbox
            checked={useBusiness}
            onChange={(e) => setUseBusiness(e.target.checked)}
            label="Same as my business address"
            description={initial.businessAddress ? `${initial.businessAddress.line1}, ${initial.businessAddress.city}` : "Add your business address in Settings, or enter a pickup address below."}
          />
          {!useBusiness && (
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Address" required error={err("pickupAddress.line1")} className="md:col-span-2">
                <TextInput value={addr.line1} onChange={(e) => setAddr({ ...addr, line1: e.target.value })} placeholder="Shop / house, street" />
              </Field>
              <Field label="Area">
                <TextInput value={addr.area} onChange={(e) => setAddr({ ...addr, area: e.target.value })} placeholder="e.g. Gulberg" />
              </Field>
              <Field label="City" required error={err("pickupAddress.city")}>
                <CityInput value={addr.city} onChange={(city) => setAddr((a) => ({ ...a, city }))} placeholder="e.g. Lahore" />
              </Field>
              <Field label="Contact name">
                <TextInput value={addr.name} onChange={(e) => setAddr({ ...addr, name: e.target.value })} />
              </Field>
              <Field label="Contact phone" error={err("pickupAddress.phone")}>
                <PhoneInput value={addr.phone} onChange={(v: string) => setAddr({ ...addr, phone: v })} />
              </Field>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Booking defaults" description="Used when you book with one tap or book many orders at once." />
        <CardBody className="space-y-4">
          <Field label="Which courier to pick">
            <Select value={rule} onChange={(e) => setRule(e.target.value as DefaultCourierRule)} options={RULES} />
          </Field>
          {rule === "preferred" && (
            <Field label="Favourite courier" required error={err("preferredCourier")} hint={`If it can't deliver to a city, the cheapest cash-on-delivery courier is used.${COURIERS.length > initial.bookableCouriers.length ? ` Coming soon: ${COURIERS.filter((c) => !initial.bookableCouriers.includes(c)).map(courierName).join(", ")}.` : ""}`}>
              <Select value={preferred} onChange={(e) => setPreferred(e.target.value)} placeholder="Choose a courier" options={COURIERS.filter((c) => initial.bookableCouriers.includes(c) || c === initial.preferredCourier).map((c) => ({ value: c, label: initial.bookableCouriers.includes(c) ? courierName(c) : `${courierName(c)} (coming soon)` }))} />
            </Field>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Weight when a product has none (kg)" error={err("defaultWeightGrams")}>
              <TextInput type="number" inputMode="decimal" min={0.1} step={0.1} value={kg} onChange={(e) => setKg(e.target.value)} />
            </Field>
          </div>
          <Checkbox checked={fragile} onChange={(e) => setFragile(e.target.checked)} label="Mark parcels fragile by default" description="Glass, electronics, perfume — couriers charge a little extra" />
        </CardBody>
        <CardFooter>
          <Button type="submit" loading={save.isPending}>
            Save settings
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}

export default function ShippingSettingsForm() {
  const query = useShippingSettings();
  return (
    <>
      <PageHeader
        backLink={
          <Link href="/dashboard/shipping" className="inline-flex min-h-11 items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800">
            <ArrowLeft size={16} aria-hidden /> Shipping
          </Link>
        }
        title="Shipping settings"
        description="Pickup address and how couriers are chosen."
      />
      <div className="max-w-3xl">
        {query.isLoading ? (
          <Card className="p-5">
            <SkeletonText lines={5} />
          </Card>
        ) : query.isError || !query.data ? (
          <Card>
            <ErrorState onRetry={() => void query.refetch()} />
          </Card>
        ) : (
          <Form initial={query.data} />
        )}
      </div>
    </>
  );
}
