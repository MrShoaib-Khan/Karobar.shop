"use client";

import { FlaskConical } from "lucide-react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { Button, Card, CardBody } from "@/components/ui";
import { apiPost } from "@/lib/fetcher";
import { formatRs } from "@/services/orders/format";

/** Development stand-in for a wallet / card gateway: "Simulate success / failure". */
export default function MockGateway() {
  const { token } = useParams<{ token: string }>();
  const sp = useSearchParams();
  const router = useRouter();
  const [busy, setBusy] = useState<"paid" | "failed" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ref = sp.get("ref") ?? "";
  const amount = Number(sp.get("amount") ?? 0);

  const send = async (outcome: "paid" | "failed") => {
    setBusy(outcome);
    setError(null);
    try {
      await apiPost("/api/webhooks/payments/mock", { ref, outcome, sig: sp.get("sig"), amount });
      router.replace(`/pay/${token}?result=${outcome === "paid" ? "success" : "failed"}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setBusy(null);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-8">
      <Card>
        <CardBody className="space-y-5 py-6 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-50 text-violet-600">
            <FlaskConical size={26} aria-hidden />
          </span>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">Test payment gateway</h1>
            <p className="mt-1 text-sm text-slate-500">No real money moves. Use this to try the payment flow while no wallet or card gateway is connected.</p>
          </div>
          <p className="text-3xl font-extrabold tracking-tight text-slate-900">{formatRs(amount)}</p>
          <p className="text-xs text-slate-400">Ref {ref}</p>
          <div className="grid gap-2">
            <Button size="lg" onClick={() => void send("paid")} loading={busy === "paid"} disabled={busy !== null}>
              Simulate success
            </Button>
            <Button size="lg" variant="secondary" onClick={() => void send("failed")} loading={busy === "failed"} disabled={busy !== null}>
              Simulate failure
            </Button>
          </div>
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
        </CardBody>
      </Card>
    </main>
  );
}
