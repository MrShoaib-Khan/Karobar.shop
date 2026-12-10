"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ShieldOff } from "lucide-react";
import { useState } from "react";

import { Button, Card, CardBody, CardHeader, ConfirmDialog, useToast } from "@/components/ui";
import { apiPost, isApiError } from "@/lib/fetcher";
import { DELETED_CUSTOMER_NAME } from "@/services/privacy/constants";
import type { CustomerDTO } from "@/types/customer";

import { customerKeys } from "./hooks";

/** "Delete customer data" card on the customer screen (customer asked to be forgotten). */
export default function DeleteCustomerData({ customer }: { customer: CustomerDTO }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const erase = useMutation({
    mutationFn: () => apiPost(`/api/customers/${customer.id}/anonymize`, { confirm: true }),
    onSuccess: () => {
      toast.success("Customer data deleted");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: customerKeys.one(customer.id) });
      void qc.invalidateQueries({ queryKey: ["customers", "list"] });
    },
    onError: (e) => {
      toast.error(isApiError(e) ? e.message : "Couldn't delete the data. Please try again.");
      setOpen(false);
    },
  });

  const deleted = customer.name === DELETED_CUSTOMER_NAME && !customer.phone && customer.addresses.length === 0;

  return (
    <Card>
      <CardHeader title="Privacy" />
      <CardBody className="space-y-3 text-sm">
        {deleted ? (
          <p className="text-slate-600">This customer&apos;s personal data was deleted. Order amounts and statuses are kept for your accounts.</p>
        ) : (
          <>
            <p className="text-slate-600">If this customer asks you to delete their details, remove their name, phone, addresses and chats here. Order amounts stay in your reports.</p>
            <Button variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700" icon={<ShieldOff size={16} aria-hidden />} onClick={() => setOpen(true)}>
              Delete customer data
            </Button>
          </>
        )}
      </CardBody>
      <ConfirmDialog
        open={open}
        tone="danger"
        title={`Delete ${customer.name}'s data?`}
        description="Their name, phone number, addresses, notes and chat messages are removed from this customer, their orders, parcels and payments. Amounts and statuses are kept. This can't be undone."
        confirmLabel="Delete data"
        loading={erase.isPending}
        onConfirm={() => erase.mutate()}
        onCancel={() => setOpen(false)}
      />
    </Card>
  );
}
