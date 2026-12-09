"use client";

import { useState, type FormEvent } from "react";

import { Button, Card, CardBody, CardFooter, CardHeader, Checkbox, Field, TextInput, useToast } from "@/components/ui";
import { apiPatch } from "@/lib/fetcher";

import { fieldErr, FormAlert } from "./formBits";
import { useSettingsMutation, type SellerSettings } from "./useSettings";

const digits = (v: string) => v.replace(/\D/g, "");
const withCommas = (v: string) => (v ? Number(v).toLocaleString("en-PK") : "");

export default function OrdersSection({ settings }: { settings: SellerSettings }) {
  const toast = useToast();
  const o = settings.orders;
  const [sla, setSla] = useState(String(o.confirmSlaHours ?? 24));
  const [autoCancel, setAutoCancel] = useState(o.autoCancelUnconfirmed ?? true);
  const [codLimit, setCodLimit] = useState(String(o.codLimit ?? 50000));
  const [lowStock, setLowStock] = useState(o.lowStockAlerts ?? true);
  const save = useSettingsMutation((body: Record<string, unknown>) => apiPatch<SellerSettings>("/api/settings/orders", body));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      { confirmSlaHours: Number(sla || 0), autoCancelUnconfirmed: autoCancel, codLimit: Number(codLimit || 0), lowStockAlerts: lowStock },
      { onSuccess: () => toast.success("Order settings saved") }
    );
  };

  return (
    <Card>
      <form onSubmit={submit} noValidate>
        <CardHeader title="Order settings" description="Rules for new orders from every channel." />
        <CardBody className="space-y-5">
          <div className="space-y-2">
            <Field label="Confirm orders within" hint="Orders you haven't confirmed in this time are cancelled and stock goes back." error={fieldErr(save.error, "confirmSlaHours")}>
              <div className="flex items-center gap-2">
                <TextInput inputMode="numeric" value={sla} onChange={(e) => setSla(digits(e.target.value))} className="w-24" aria-label="Hours" />
                <span className="text-sm text-slate-600">hours</span>
              </div>
            </Field>
            <Checkbox checked={autoCancel} onChange={(e) => setAutoCancel(e.target.checked)} label="Auto-cancel unconfirmed orders" description="Turn off to keep them pending until you decide." />
          </div>
          <Field label="Cash on delivery limit" hint="Orders above this amount need advance payment. Default Rs 50,000." error={fieldErr(save.error, "codLimit")}>
            <TextInput inputMode="numeric" prefix="Rs" value={withCommas(codLimit)} onChange={(e) => setCodLimit(digits(e.target.value).slice(0, 8))} className="sm:max-w-xs" />
          </Field>
          <Checkbox checked={lowStock} onChange={(e) => setLowStock(e.target.checked)} label="Low-stock alerts" description="Get a notification when a product is running out." />
          <FormAlert error={save.error} fields={["confirmSlaHours", "codLimit"]} />
        </CardBody>
        <CardFooter>
          <Button type="submit" loading={save.isPending} className="w-full sm:w-auto">
            Save order settings
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
