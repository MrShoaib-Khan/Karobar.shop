"use client";

import { AlertTriangle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Card, CardBody, CardHeader, ConfirmDialog, Field, Textarea } from "@/components/ui";
import { apiPost } from "@/lib/fetcher";

import { FormAlert } from "./formBits";

export default function DangerSection() {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const confirm = async () => {
    setLoading(true);
    setError(null);
    try {
      await apiPost("/api/settings/deletion", { confirm: true, ...(reason.trim() ? { reason: reason.trim() } : {}) });
      router.replace("/auth/login");
    } catch (err) {
      setError(err);
      setLoading(false);
      setOpen(false);
    }
  };

  return (
    <Card className="border-red-200">
      <CardHeader title="Delete account" description="Close your Karobar.shop account and ask us to delete your data." />
      <CardBody className="space-y-4">
        <div className="flex gap-3 rounded-xl bg-red-50 px-3.5 py-3 text-sm text-red-800">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden />
          <p>
            You&apos;ll be logged out and won&apos;t be able to log in again. Our team then deletes your shop, products, orders and customer data. Pending payouts and
            open orders should be settled first.
          </p>
        </div>
        <Field label="Why are you leaving?" hint="Optional — it helps us improve.">
          <Textarea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <FormAlert error={error} />
        <Button variant="danger" onClick={() => setOpen(true)} className="w-full sm:w-auto">
          Request account deletion
        </Button>
      </CardBody>
      <ConfirmDialog
        open={open}
        tone="danger"
        title="Delete your account?"
        description="You'll be logged out now and your data will be deleted by our team. This can't be undone once processed."
        confirmLabel="Delete my account"
        loading={loading}
        onConfirm={confirm}
        onCancel={() => setOpen(false)}
      />
    </Card>
  );
}
