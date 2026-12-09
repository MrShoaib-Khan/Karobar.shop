"use client";

import { useId, useState, type FormEvent } from "react";

import { CATEGORY_OPTIONS, CityOptions } from "@/components/onboarding/shared";
import { Button, Card, CardBody, CardFooter, CardHeader, Field, Select, Textarea, TextInput, useToast } from "@/components/ui";
import { PROVINCES } from "@/constants/geo";
import { apiPatch } from "@/lib/fetcher";

import LogoUploader from "./LogoUploader";
import { fieldErr, FormAlert } from "./formBits";
import { useSettingsMutation, type SellerSettings } from "./useSettings";

const localPhone = (e164: string) => (e164.startsWith("+92") ? `0${e164.slice(3)}` : e164);

export default function ProfileSection({ settings }: { settings: SellerSettings }) {
  const toast = useToast();
  const cityList = useId();
  const p = settings.profile;
  const [form, setForm] = useState({
    businessName: p.businessName,
    category: p.category,
    description: p.description,
    city: p.city,
    province: p.province,
    address: p.address,
    contactPhone: p.contactPhone ? localPhone(p.contactPhone) : "",
  });
  const save = useSettingsMutation((body: typeof form) => apiPatch<SellerSettings>("/api/settings/profile", body));
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(form, { onSuccess: () => toast.success("Business profile saved") });
  };
  const err = (field: string) => fieldErr(save.error, field);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Logo" description="Shown in your dashboard and to customers." />
        <CardBody>
          <LogoUploader logoUrl={p.logoUrl} businessName={p.businessName} onError={(m) => toast.error("Logo not saved", m)} />
        </CardBody>
      </Card>

      <Card>
        <form onSubmit={submit} noValidate>
          <CardHeader title="Business details" description="How customers and couriers see your business." />
          <CardBody className="space-y-4">
            <Field label="Business name" required error={err("businessName")}>
              <TextInput value={form.businessName} onChange={set("businessName")} autoComplete="organization" />
            </Field>
            <Field label="Category" error={err("category")}>
              <Select value={form.category} onChange={set("category")} placeholder="Choose a category" options={CATEGORY_OPTIONS.map(({ value, label }) => ({ value, label }))} />
            </Field>
            <Field label="About your business" hint="A line or two — your AI agent uses this to describe your shop." error={err("description")}>
              <Textarea rows={3} maxLength={1000} value={form.description} onChange={set("description")} placeholder="e.g. Handmade lawn suits and dupattas, delivered all over Pakistan." />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="City" error={err("city")}>
                <TextInput value={form.city} onChange={set("city")} list={cityList} autoComplete="address-level2" placeholder="e.g. Lahore" />
              </Field>
              <CityOptions id={cityList} />
              <Field label="Province" error={err("province")}>
                <Select value={form.province} onChange={set("province")} placeholder="Choose province" options={PROVINCES.map((v) => ({ value: v, label: v }))} />
              </Field>
            </div>
            <Field label="Address" hint="Used for courier pickups." error={err("address")}>
              <Textarea rows={2} value={form.address} onChange={set("address")} autoComplete="street-address" placeholder="Shop / street, area" />
            </Field>
            <Field label="Customer contact number" hint="Optional — the number customers can call. Can be different from your login number." error={err("contactPhone")}>
              <TextInput type="tel" inputMode="tel" value={form.contactPhone} onChange={set("contactPhone")} placeholder="0300 1234567" />
            </Field>
            <FormAlert error={save.error} fields={Object.keys(form)} />
          </CardBody>
          <CardFooter>
            <Button type="submit" loading={save.isPending} className="w-full sm:w-auto">
              Save changes
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
