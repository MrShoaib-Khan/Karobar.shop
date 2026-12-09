"use client";

import { useState } from "react";

import { Button, Field, Modal, TextInput, Textarea, useToast } from "@/components/ui";
import { isApiError, type FieldErrors } from "@/lib/fetcher";
import { displayPhone } from "@/services/orders/format";
import type { CustomerDTO } from "@/types/customer";
import { customerCreateSchema, type CustomerCreateInput } from "@/validators/customers";

import { CityOptions } from "../orders/bits";

import { useCreateCustomer, useUpdateCustomer } from "./hooks";

/** Add or edit a customer (name, phone, email, main address, notes). */
export default function CustomerFormModal({
  customer,
  open,
  onClose,
  onSaved,
}: {
  /** Omit to add a new customer. */
  customer?: CustomerDTO;
  open: boolean;
  onClose: () => void;
  onSaved?: (c: CustomerDTO) => void;
}) {
  const toast = useToast();
  const createM = useCreateCustomer();
  const updateM = useUpdateCustomer(customer?.id ?? "");
  const saving = createM.isPending || updateM.isPending;
  const first = customer?.addresses[0];

  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ? displayPhone(customer.phone) : "");
  const [email, setEmail] = useState(customer?.email ?? "");
  const [line1, setLine1] = useState(first?.line1 ?? "");
  const [area, setArea] = useState(first?.area ?? "");
  const [city, setCity] = useState(first?.city ?? "");
  const [landmark, setLandmark] = useState(first?.landmark ?? "");
  const [notes, setNotes] = useState(customer?.notes ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const err = (k: string) => errors[k]?.[0];

  const save = () => {
    const hasAddress = Boolean(line1.trim() || city.trim());
    const mainAddress = hasAddress ? [{ ...(first ?? {}), line1, area, city, landmark }] : [];
    const addresses = [...mainAddress, ...(customer?.addresses.slice(1) ?? [])] as CustomerCreateInput["addresses"];
    const body: CustomerCreateInput = { name, phone, email, notes, addresses };

    const check = customerCreateSchema.safeParse(body);
    if (!check.success) {
      const out: Record<string, string[]> = {};
      for (const i of check.error.issues) (out[i.path.map(String).join(".")] ??= []).push(i.message);
      return setErrors(out);
    }
    setErrors({});
    const handlers = {
      onSuccess: (c: CustomerDTO) => {
        toast.success(customer ? "Customer saved" : `${c.name} added`);
        onSaved?.(c);
        onClose();
      },
      onError: (e: Error) => {
        setErrors(isApiError(e) ? (e.errors ?? {}) : {});
        toast.error(isApiError(e) ? e.message : "Couldn't save the customer");
      },
    };
    if (customer) updateM.mutate(body, handlers);
    else createM.mutate(body, handlers);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!saving}
      title={customer ? "Edit customer" : "Add customer"}
      description={customer ? undefined : "Customers are also added automatically when you create an order."}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving}>
            {customer ? "Save customer" : "Add customer"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Name" required error={err("name")}>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sana Malik" data-autofocus />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone" required error={err("phone")}>
            <TextInput type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0300 1234567" />
          </Field>
          <Field label="Email" hint="Optional" error={err("email")}>
            <TextInput type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
        </div>
        <Field label="Address" hint="Optional" error={err("addresses.0.line1")}>
          <TextInput value={line1} onChange={(e) => setLine1(e.target.value)} placeholder="House 12, Street 4" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Area" error={err("addresses.0.area")}>
            <TextInput value={area} onChange={(e) => setArea(e.target.value)} />
          </Field>
          <Field label="City" error={err("addresses.0.city")}>
            <TextInput value={city} onChange={(e) => setCity(e.target.value)} list="pk-cities-customer" />
          </Field>
        </div>
        <CityOptions id="pk-cities-customer" />
        <Field label="Landmark" error={err("addresses.0.landmark")}>
          <TextInput value={landmark} onChange={(e) => setLandmark(e.target.value)} />
        </Field>
        <Field label="Notes" hint="Only you see these" error={err("notes")}>
          <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} placeholder="e.g. Prefers evening delivery" />
        </Field>
      </div>
    </Modal>
  );
}
